"use client";
// ═══════════════════════════════════════════════════════════════════
// TICKET DE VENTA — 80 o 58 mm (comprobante interno, no es factura)
// El ancho del rollo, el tamaño de letra y las copias salen de Configuración → Impresora y ticket.
// /ticket/prueba         → ticket de prueba con los datos de Configuración (para probar la impresora)
// /ticket/123            → se ve en pantalla con botón Imprimir
// /ticket/123?imprimir=1 → se imprime solo (lo usa Ventas desde un marco oculto)
// /ticket/123?k=CLAVE    → link PÚBLICO que se le manda al cliente por WhatsApp
// Sin la clave, los datos vienen de /api/pos/sales/[id]: sin sesión iniciada no muestra nada.
// ═══════════════════════════════════════════════════════════════════
import { metodoLabel } from "@/lib/metodos";
import { discountLabel } from "@/lib/descuento";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

type Data = {
  sale: {
    id: number; status: string; created_at: string; price_list: string; seller_name: string | null;
    subtotal: number; discount: number; total: number; customer_name: string | null; customer_doc: string | null; customer_address?: string | null;
    items: { name: string; quantity: number; unit_price: number; subtotal: number }[];
    payments: { method: "cash" | "transfer"; amount: number }[];
  };
  business: { name: string; phone: string; address: string; cuit?: string; header: string; footer: string };
  print?: { width: 58 | 80; font: "chica" | "normal" | "grande"; copies: 1 | 2 | 3 };
};

// Ticket de prueba (Configuración → "Imprimir ticket de prueba")
function sampleData(cfg: any): Data {
  const items = [
    { name: "CARGADOR RAPIDO 20W USB-C", quantity: 1, unit_price: 9000, subtotal: 9000 },
    { name: "FUNDA SILICONA SAMSUNG A54", quantity: 2, unit_price: 3500, subtotal: 7000 },
    { name: "CABLE USB TIPO C 1 METRO REFORZADO", quantity: 1, unit_price: 2500, subtotal: 2500 },
  ];
  return {
    sale: { id: 0, status: "completed", created_at: new Date().toISOString(), price_list: "retail", seller_name: "Prueba",
            subtotal: 18500, discount: 0, total: 18500, customer_name: null, customer_doc: null, items,
            payments: [{ method: "cash", amount: 18500 }] },
    business: { name: cfg.business_name, phone: cfg.ticket_phone, address: cfg.ticket_address, cuit: cfg.ticket_cuit,
                header: cfg.ticket_header, footer: cfg.ticket_footer },
    print: { width: cfg.ticket_width_mm, font: cfg.ticket_font, copies: cfg.ticket_copies },
  };
}

// Tickets largos: se imprimen en boletas de a 20 productos; la última suma todas
const POR_BOLETA = 20;

const money = (n: number) =>
  "$ " + new Intl.NumberFormat("es-AR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n || 0);

// Ancho imprimible: 80 mm → 72 mm · 58 mm → 48 mm. Letra: chica / normal / grande.
const FONT = { chica: 11, normal: 12, grande: 14 } as const;
// Tamaño de la hoja = ancho del rollo × alto del ticket (medido en pantalla).
// Así Chrome no usa A4: en la térmica sale del largo justo y en PDF queda del tamaño del ticket.
const css = (w: 58 | 80, f: keyof typeof FONT, altoMm: number | null) => {
  const px = FONT[f] ?? 12, inner = w === 58 ? 48 : 72;
  return CSS.replace("__PAGE__", `${w}mm ${altoMm ?? 297}mm`).replace("__INNER__", `${inner}mm`).replace("__SCREEN__", `${w}mm`)
    .replace("__FS__", `${px}px`).replace("__FSS__", `${px - 1}px`).replace("__FSN__", `${px + 4}px`).replace("__FST__", `${px + 5}px`);
};

const CSS = `
  @page { size: __PAGE__; margin: 0; }
  html, body { background: #fff !important; color: #000 !important; overflow: visible !important; }
  .tk { width: __INNER__; margin: 0 auto; padding: 4mm 0 6mm; font-family: "Courier New", ui-monospace, monospace; font-size: __FS__; line-height: 1.35; color: #000; }
  .tk * { color: #000; }
  .c { text-align: center; }
  .b { font-weight: 700; }
  .name { font-size: __FSN__; font-weight: 800; letter-spacing: .02em; text-transform: uppercase; }
  .hr { border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .row > span:last-child { white-space: nowrap; text-align: right; }
  .item { margin: 3px 0; }
  .item-name { word-break: break-word; }
  .small { font-size: __FSS__; }
  .total { font-size: __FST__; font-weight: 800; }
  .void { border: 2px solid #000; text-align: center; font-weight: 800; font-size: 15px; padding: 4px; margin: 6px 0; }
  .screen-bar { position: sticky; top: 0; display: flex; justify-content: center; gap: 8px; padding: 10px; background: #f3f4f6; border-bottom: 1px solid #e5e7eb; font-family: system-ui, sans-serif; }
  .screen-bar button { padding: 8px 16px; border-radius: 8px; border: 1px solid #00B4D8; background: #00B4D8; color: #fff !important; font-weight: 700; cursor: pointer; font-size: 14px; }
  .screen-bar button.ghost { background: #fff; color: #444 !important; border-color: #e5e7eb; }
  @media screen { body { background: #e5e7eb !important; } .tk { background: #fff; padding: 6mm 4mm; margin: 16px auto; box-shadow: 0 4px 16px rgba(0,0,0,.12); width: __SCREEN__; } }
  .part { border: 1px solid #000; text-align: center; font-weight: 800; padding: 2px; margin-top: 4px; }
  .tk + .tk { break-before: page; page-break-before: always; }
  @media print { .screen-bar { display: none !important; } .tk + .tk { margin-top: 0; } }
`;

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [autoPrint, setAutoPrint] = useState(false);
  const [publicView, setPublicView] = useState(false);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    setAutoPrint(qs.get("imprimir") === "1");
    const k = qs.get("k");
    setPublicView(!!k);
    if (id === "prueba") {
      fetch("/api/config", { credentials: "include", cache: "no-store" })
        .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Iniciá sesión para imprimir la prueba"); return d; })
        .then((cfg) => setData(sampleData(cfg)))
        .catch((e) => setErr(e.message));
      return;
    }
    const url = k ? `/api/ticket/${encodeURIComponent(id)}?k=${encodeURIComponent(k)}` : `/api/pos/sales/${encodeURIComponent(id)}`;
    fetch(url, { credentials: "include" })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "No se pudo cargar el ticket"); return d; })
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [id]);

  // Mide el ticket más largo (cada boleta o copia va en su propia hoja) → alto de la hoja en mm
  const [altoMm, setAltoMm] = useState<number | null>(null);
  useEffect(() => {
    if (!data) return;
    const medir = () => {
      const els = Array.from(document.querySelectorAll<HTMLElement>(".tk"));
      if (!els.length) return;
      const px = Math.max(...els.map((e) => e.scrollHeight));
      setAltoMm(Math.ceil((px * 25.4) / 96) + 4);   // px → mm, más un margen chico para el corte
    };
    medir();
    (document as any).fonts?.ready?.then(medir).catch(() => {});
  }, [data]);

  // Imprime apenas está dibujado y medido
  useEffect(() => {
    if (data && autoPrint && altoMm) {
      const t = setTimeout(() => window.print(), 150);
      return () => clearTimeout(t);
    }
  }, [data, autoPrint, altoMm]);

  if (err) return <div style={{ padding: 20, fontFamily: "system-ui", color: "#b91c1c" }}>{err}</div>;
  if (!data) return <div style={{ padding: 20, fontFamily: "system-ui", color: "#666" }}>Cargando…</div>;

  const { sale: s, business: b } = data;
  const pr = data.print || { width: 80, font: "normal", copies: 1 };
  const prueba = id === "prueba";
  const d = new Date(s.created_at);
  const date = d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const time = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const units = s.items.reduce((n, i) => n + i.quantity, 0);
  type It = (typeof s.items)[number];
  const partes: It[][] = [];
  for (let i = 0; i < s.items.length; i += POR_BOLETA) partes.push(s.items.slice(i, i + POR_BOLETA));
  if (!partes.length) partes.push([]);
  const sumar = (its: It[]) => Math.round(its.reduce((n, i) => n + Number(i.subtotal), 0) * 100) / 100;
  const unidades = (its: It[]) => its.reduce((n, i) => n + i.quantity, 0);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css(pr.width, pr.font, altoMm) }} />
      {!autoPrint && (
        <div className="screen-bar">
          <button onClick={() => window.print()}>{publicView ? "Guardar / Imprimir" : "Imprimir"}</button>
          {!publicView && <button className="ghost" onClick={() => { window.close(); setTimeout(() => history.back(), 200); }}>Cerrar</button>}
        </div>
      )}
      {/* Copias (Configuración): en el link público para el cliente va una sola */}
      {Array.from({ length: publicView ? 1 : pr.copies }).flatMap((_, copia) => partes.map((items, pi) => {
        const ultima = pi === partes.length - 1, varias = partes.length > 1;
        return (
          <div className="tk" key={`${copia}-${pi}`}>
            <div className="c">
              <div className="name">{b.name}</div>
              {b.header && <div className="small" style={{ whiteSpace: "pre-line" }}>{b.header}</div>}
              {b.address && <div className="small">{b.address}</div>}
              {b.phone && <div>Tel: {b.phone}</div>}
              {b.cuit && <div className="small">CUIT: {b.cuit}</div>}
            </div>
            <div className="hr" />
            {prueba && <div className="void">TICKET DE PRUEBA</div>}
            {pr.copies > 1 && !publicView && <div className="c small b">{copia === 0 ? "ORIGINAL" : `COPIA ${copia}`}</div>}
            <div className="row" style={{ flexWrap: "wrap" }}><span className="b" style={{ whiteSpace: "nowrap" }}>Ticket N° {String(s.id).padStart(6, "0")}</span><span>{date} {time}</span></div>
            {varias && <div className="part">BOLETA {pi + 1} DE {partes.length}</div>}
            <div>Cliente: {s.customer_name ? `${s.customer_name}${s.customer_doc ? ` (${s.customer_doc})` : ""}` : "Consumidor final"}</div>
            {s.customer_name && s.customer_address && <div>Dirección: {s.customer_address}</div>}
            {s.seller_name && <div>Atendió: {s.seller_name}</div>}
            {s.price_list === "wholesale" && <div>Lista: Mayorista</div>}
            {s.status === "voided" && <div className="void">VENTA ANULADA</div>}
            <div className="hr" />

            {items.map((it, i) => (
              <div key={i} className="item">
                <div className="item-name">{it.name}</div>
                <div className="row"><span>{it.quantity} x {money(it.unit_price)}</span><span>{money(it.subtotal)}</span></div>
              </div>
            ))}

            <div className="hr" />
            {!ultima ? (
              <>
                <div className="row small"><span>{unidades(items)} {unidades(items) === 1 ? "artículo" : "artículos"}</span><span /></div>
                <div className="row b"><span>Subtotal boleta {pi + 1}</span><span>{money(sumar(items))}</span></div>
                <div className="hr" />
                <div className="c small">Continúa en la boleta {pi + 2} de {partes.length}</div>
              </>
            ) : (
              <>
                {varias && partes.map((p2, k) => (
                  <div key={k} className="row small"><span>Boleta {k + 1} ({p2.length} prod.)</span><span>{money(sumar(p2))}</span></div>
                ))}
                {varias && <div className="hr" />}
                <div className="row small"><span>{units} {units === 1 ? "artículo" : "artículos"}{varias ? ` en ${partes.length} boletas` : ""}</span><span /></div>
                {s.discount > 0 && (
                  <>
                    <div className="row"><span>Subtotal</span><span>{money(s.subtotal)}</span></div>
                    <div className="row"><span>{discountLabel(s.subtotal, s.discount)}</span><span>- {money(s.discount)}</span></div>
                  </>
                )}
                <div className="row total"><span>{varias ? "TOTAL GENERAL" : "TOTAL"}</span><span>{money(s.total)}</span></div>
                {s.payments.map((p, i) => (
                  <div key={i} className="row"><span>{metodoLabel(p.method)}</span><span>{money(p.amount)}</span></div>
                ))}
                <div className="hr" />
                <div className="c">
                  <div className="b" style={{ whiteSpace: "pre-line" }}>{b.footer}</div>
                  <div className="small" style={{ marginTop: 4 }}>Comprobante no válido como factura</div>
                </div>
              </>
            )}
          </div>
        );
      }))}
    </>
  );
}
