"use client";
// ═══════════════════════════════════════════════════════════════════
// TICKET DE VENTA — 80 o 58 mm (comprobante interno, no es factura)
// El ancho del rollo, el tamaño de letra y las copias salen de Configuración → Impresora y ticket.
// /ticket/prueba         → ticket de prueba con los datos de Configuración (para probar la impresora)
// /ticket/123            → se ve en pantalla con botón Imprimir
// /ticket/123?imprimir=1 → se imprime solo (lo usa Ventas desde un marco oculto)
// /ticket/123?k=CLAVE    → link PÚBLICO que se le manda al cliente por WhatsApp
// ?formato=a4 / ?formato=ticket → hoja A4 estilo factura (NO oficial) o ticket de rollo.
//                          Sin formato: el de Configuración → Impresora y ticket.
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
    customer_phone?: string | null;
    items: { name: string; quantity: number; unit_price: number; subtotal: number; code?: string | null; rapido?: boolean }[];
    payments: { method: "cash" | "transfer"; amount: number }[];
  };
  business: { name: string; phone: string; address: string; cuit?: string; header: string; footer: string; iva?: string; iibb?: string; inicio?: string };
  print?: { width: 58 | 80; font: "chica" | "normal" | "grande"; bold?: boolean; copies: 1 | 2 | 3; format?: "ticket" | "a4" };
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
                header: cfg.ticket_header, footer: cfg.ticket_footer, iva: cfg.ticket_iva, iibb: cfg.ticket_iibb, inicio: cfg.ticket_inicio },
    print: { width: cfg.ticket_width_mm, font: cfg.ticket_font, bold: cfg.ticket_bold, copies: cfg.ticket_copies, format: cfg.print_format },
  };
}

// Tickets largos: se imprimen en boletas de a 20 productos; la última suma todas
const POR_BOLETA = 20;

const money = (n: number) =>
  "$ " + new Intl.NumberFormat("es-AR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n || 0);

// Ancho imprimible: 80 mm → 72 mm · 58 mm → 48 mm. Letra: chica / normal / grande.
const FONT = { chica: 10, normal: 11, grande: 13 } as const;
// Tamaño de la hoja = ancho del rollo × alto del ticket (medido en pantalla).
// Así Chrome no usa A4: en la térmica sale del largo justo y en PDF queda del tamaño del ticket.
const css = (w: 58 | 80, f: keyof typeof FONT, altoMm: number | null, bold = false) => {
  const px = FONT[f] ?? 11, inner = w === 58 ? 48 : 72;
  return CSS.replace("__PAGE__", `${w}mm ${altoMm ?? 297}mm`).replace("__INNER__", `${inner}mm`).replace("__SCREEN__", `${w}mm`)
    .replace("__FW__", bold ? "700" : "400")
    .replace("__FS__", `${px}px`).replace("__FSS__", `${px - 1}px`).replace("__FSN__", `${px + 3}px`).replace("__FST__", `${px + 4}px`);
};

const CSS = `
  @page { size: __PAGE__; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; color: #000 !important; overflow: visible !important; }
  /* Formato como el del programa anterior: letra Tahoma/Verdana normal, negra pura (Configuración → Letra: Negrita si sale clarita) */
  .tk { width: __INNER__; margin: 0 auto; padding: 1mm 0 2mm; font-family: Tahoma, Verdana, "DejaVu Sans", Arial, sans-serif; font-size: __FS__; font-weight: __FW__;
        line-height: 1.25; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; text-rendering: geometricPrecision; }
  .tk * { color: #000 !important; }
  .c { text-align: center; }
  .b { font-weight: 700; }
  .name { font-size: __FSN__; font-weight: 700; text-transform: uppercase; }
  .gap { height: 2.2mm; }
  .kv { display: grid; grid-template-columns: 46% 1fr; column-gap: 4px; }
  .cols, .ln { display: grid; grid-template-columns: 4.5ch minmax(0, 1fr); column-gap: 4px; }
  .ln { margin-top: 3px; }
  .ln .n { overflow-wrap: anywhere; }
  .pr { display: flex; justify-content: flex-end; gap: 10px; white-space: nowrap; }
  .pr span { min-width: 15ch; text-align: right; }
  .pr span:first-child { min-width: 0; }
  .tot { margin: 6px 0 0 30%; }
  .tot .row { margin: 1px 0; }
  .hr { border-top: 2px dashed #000; margin: 3px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  .row > span:last-child { white-space: nowrap; text-align: right; }
  .item { margin: 1px 0; }
  .item-name { word-break: break-word; }
  /* Renglón de artículo: CANT | NOMBRE (usa todo el ancho que sobra) | IMPORTE */
  .it { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 5px; align-items: start; margin: 2px 0; }
  .it .q { min-width: 2ch; text-align: right; }
  .it .n { overflow-wrap: anywhere; }
  .it .p { white-space: nowrap; text-align: right; }
  .it .cu { grid-column: 2 / 4; }
  .it-h { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 5px; }
  .small { font-size: __FSS__; }
  .total { font-size: __FST__; font-weight: 700; }
  .void { border: 2px solid #000; text-align: center; font-weight: 800; font-size: 15px; padding: 4px; margin: 6px 0; }
  .screen-bar { position: sticky; top: 0; display: flex; justify-content: center; gap: 8px; padding: 10px; background: #f3f4f6; border-bottom: 1px solid #e5e7eb; font-family: system-ui, sans-serif; }
  .screen-bar button { padding: 8px 16px; border-radius: 8px; border: 1px solid #00B4D8; background: #00B4D8; color: #fff !important; font-weight: 700; cursor: pointer; font-size: 14px; }
  .screen-bar button.ghost { background: #fff; color: #444 !important; border-color: #e5e7eb; }
  @media screen { body { background: #e5e7eb !important; } .tk { background: #fff; padding: 6mm 4mm; margin: 16px auto; box-shadow: 0 4px 16px rgba(0,0,0,.12); width: __SCREEN__; } }
  .part { border: 1px solid #000; text-align: center; font-weight: 800; padding: 2px; margin-top: 4px; }
  .tk + .tk { break-before: page; page-break-before: always; }
  @media print { .screen-bar { display: none !important; } .tk + .tk { margin-top: 0; } }
`;

// "Forma de Pago" como en el programa anterior: CONTADO (efectivo), TRANSFERENCIA o las dos
function formaPago(pays: { method: string; amount: number }[]) {
  const m = Array.from(new Set(pays.map((p) => p.method)));
  const n: Record<string, string> = { cash: "CONTADO", transfer: "TRANSFERENCIA", account: "CTA. CTE." };
  if (!m.length) return "CONTADO";
  if (m.length === 1) return n[m[0]] || m[0].toUpperCase();
  return m.map((x) => (x === "transfer" ? "TRANSF." : n[x] || x.toUpperCase())).join(" + ");
}

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [autoPrint, setAutoPrint] = useState(false);
  const [publicView, setPublicView] = useState(false);
  const [formatoQs, setFormatoQs] = useState<"ticket" | "a4" | null>(null);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    setAutoPrint(qs.get("imprimir") === "1");
    const k = qs.get("k");
    setPublicView(!!k);
    const f = qs.get("formato"); setFormatoQs(f === "a4" || f === "ticket" ? f : null);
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
      // En pantalla el ticket tiene relleno extra arriba y abajo: se descuenta y se suma el de papel (3 mm)
      const px = Math.max(...els.map((e) => {
        const st = getComputedStyle(e);
        return e.scrollHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom);
      }));
      setAltoMm(Math.ceil((px * 25.4) / 96) + 3);   // px → mm
    };
    medir();
    (document as any).fonts?.ready?.then(medir).catch(() => {});
  }, [data]);

  const esA4 = (formatoQs ?? data?.print?.format) === "a4";
  // Imprime apenas está dibujado y medido (la hoja A4 no necesita medirse)
  useEffect(() => {
    if (data && autoPrint && (altoMm || esA4)) {
      const t = setTimeout(() => window.print(), 150);
      return () => clearTimeout(t);
    }
  }, [data, autoPrint, altoMm, esA4]);

  if (err) return <div style={{ padding: 20, fontFamily: "system-ui", color: "#b91c1c" }}>{err}</div>;
  if (!data) return <div aria-busy="true" style={{ padding: 20 }}><div style={{ height: 14, width: 160, background: "#eceff3", borderRadius: 6 }} /></div>;

  if (esA4) return <HojaA4 data={data} autoPrint={autoPrint} publicView={publicView} prueba={id === "prueba"} />;

  const { sale: s, business: b } = data;
  const pr = data.print || { width: 80, font: "normal", copies: 1 };
  const prueba = id === "prueba";
  const d = new Date(s.created_at);
  const date = d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const time = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const timeSec = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const units = s.items.reduce((n, i) => n + i.quantity, 0);
  type It = (typeof s.items)[number];
  const partes: It[][] = [];
  for (let i = 0; i < s.items.length; i += POR_BOLETA) partes.push(s.items.slice(i, i + POR_BOLETA));
  if (!partes.length) partes.push([]);
  const sumar = (its: It[]) => Math.round(its.reduce((n, i) => n + Number(i.subtotal), 0) * 100) / 100;
  const unidades = (its: It[]) => its.reduce((n, i) => n + i.quantity, 0);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css(pr.width, pr.font, altoMm, !!pr.bold) }} />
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
            {/* Encabezado como el del programa anterior: alineado a la izquierda */}
            <div className="name">{b.name}</div>
            {b.header && <div style={{ whiteSpace: "pre-line" }}>{b.header}</div>}
            {b.address && <div>{b.address}</div>}
            {b.phone && <div>{b.phone}</div>}
            {b.cuit && <div>CUIT: {b.cuit}</div>}
            <div className="gap" />
            {prueba && <div className="void">TICKET DE PRUEBA</div>}
            {pr.copies > 1 && !publicView && <div className="b">{copia === 0 ? "ORIGINAL" : `COPIA ${copia}`}</div>}
            <div className="kv"><span>REMITO X</span><span>Nº {String(s.id).padStart(6, "0")}</span></div>
            <div className="kv"><span>Forma de Pago</span><span>{formaPago(s.payments)}</span></div>
            <div className="kv"><span>{date}</span><span>{timeSec}</span></div>
            {varias && <div className="part">BOLETA {pi + 1} DE {partes.length}</div>}
            <div className="gap" />
            <div>Cliente</div>
            <div>{s.customer_name ? `${s.customer_name.toUpperCase()}${s.customer_doc ? ` (${s.customer_doc})` : ""}` : "CONSUMIDOR FINAL"}</div>
            {s.customer_name && s.customer_address && <div>{s.customer_address}</div>}
            {(s.seller_name || s.price_list === "wholesale") && (
              <div className="small">{[s.seller_name && `Atendió: ${s.seller_name}`, s.price_list === "wholesale" && "Mayorista"].filter(Boolean).join(" · ")}</div>
            )}
            {s.status === "voided" && <div className="void">VENTA ANULADA</div>}
            <div className="gap" />

            <div className="cols"><span>Cant.</span><span className="pr" style={{ justifyContent: "space-between" }}><span>Detalle</span><span style={{ display: "flex", gap: 10 }}><span>Precio</span><span>Total</span></span></span></div>
            {items.map((it, i) => (
              // Como el programa anterior: cantidad y nombre; abajo, a la derecha, precio y total
              <div key={i}>
                <div className="ln">
                  <span>{it.quantity}</span>
                  <span className="n">{it.name.toUpperCase()}{it.rapido && <span className="small"> (art. rápido)</span>}</span>
                </div>
                <div className="pr"><span>{money(it.unit_price)}</span><span>{money(it.subtotal)}</span></div>
              </div>
            ))}

            {!ultima ? (
              <div className="tot">
                <div className="row small"><span>{unidades(items)} {unidades(items) === 1 ? "artículo" : "artículos"}</span><span /></div>
                <div className="row b"><span>Subtotal boleta {pi + 1}</span><span>{money(sumar(items))}</span></div>
                <div className="small" style={{ marginTop: 4 }}>Continúa en la boleta {pi + 2} de {partes.length}</div>
              </div>
            ) : (
              <div className="tot">
                {varias && partes.map((p2, k) => (
                  <div key={k} className="row small"><span>Boleta {k + 1} ({p2.length} prod.)</span><span>{money(sumar(p2))}</span></div>
                ))}
                <div className="row"><span>Subtotal</span><span>{money(s.subtotal)}</span></div>
                <div className="row"><span>{s.discount > 0 ? discountLabel(s.subtotal, s.discount) : "Descuento"}</span><span>{money(s.discount)}</span></div>
                <div className="row total"><span>{varias ? "Total general" : "Total"}</span><span>{money(s.total)}</span></div>
                {s.payments.length > 1 && s.payments.map((p, i) => (
                  <div key={i} className="row small"><span>{metodoLabel(p.method)}</span><span>{money(p.amount)}</span></div>
                ))}
                <div className="row small"><span>{units} {units === 1 ? "artículo" : "artículos"}</span><span /></div>
              </div>
            )}
            {ultima && (
              <>
                <div className="gap" />
                {b.footer && <div style={{ whiteSpace: "pre-line" }}>{b.footer}</div>}
                <div className="small">No válido como factura</div>
              </>
            )}
          </div>
        );
      }))}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════
// HOJA A4 — con la forma de una factura de ARCA, pero NO es una factura:
// lleva la "X" (comprobante no fiscal) y "Documento no válido como factura". Sin CAE ni QR.
// Con 2 o 3 copias salen ORIGINAL / DUPLICADO / TRIPLICADO.
// ═══════════════════════════════════════════════════════════════════
const COPIAS = ["ORIGINAL", "DUPLICADO", "TRIPLICADO"];

function HojaA4({ data, autoPrint, publicView, prueba }: { data: Data; autoPrint: boolean; publicView: boolean; prueba: boolean }) {
  const { sale: s, business: b } = data;
  const copias = publicView ? 1 : (data.print?.copies || 1);
  const d = new Date(s.created_at);
  const fecha = d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const hora = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const numero = `0001-${String(s.id).padStart(8, "0")}`;
  const pago = s.payments.length > 1 ? s.payments.map((p) => `${metodoLabel(p.method)} ${money(p.amount)}`).join(" + ") : metodoLabel(s.payments[0]?.method || "cash");
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: A4_CSS }} />
      {!autoPrint && (
        <div className="a4-bar">
          <button onClick={() => window.print()}>{publicView ? "Guardar / Imprimir" : "Imprimir"}</button>
          {!publicView && <button className="ghost" onClick={() => { window.close(); setTimeout(() => history.back(), 200); }}>Cerrar</button>}
        </div>
      )}
      {Array.from({ length: copias }).map((_, ci) => (
        <div className="a4" key={ci}>
          {s.status === "voided" && <div className="a4-anulada">ANULADA</div>}
          <div className="a4-copia">{COPIAS[ci] || `COPIA ${ci + 1}`}</div>
          {/* Encabezado: emisor · letra · datos del comprobante */}
          <div className="a4-head">
            <div className="a4-emisor">
              <div className="a4-razon">{b.name}</div>
              {b.address && <div><b>Domicilio comercial:</b> {b.address}</div>}
              {b.phone && <div><b>Teléfono:</b> {b.phone}</div>}
              {b.iva && <div><b>Condición frente al IVA:</b> {b.iva}</div>}
              {b.header && <div className="a4-muted" style={{ whiteSpace: "pre-line" }}>{b.header}</div>}
            </div>
            <div className="a4-letra"><div className="x">X</div><small>NO VÁLIDO<br />COMO FACTURA</small></div>
            <div className="a4-comp">
              <div className="a4-tit">COMPROBANTE DE VENTA</div>
              <div><b>Punto de venta:</b> 0001 &nbsp; <b>Comp. N°:</b> {String(s.id).padStart(8, "0")}</div>
              <div><b>Fecha de emisión:</b> {fecha} {hora}</div>
              {b.cuit && <div><b>CUIT:</b> {b.cuit}</div>}
              {b.iibb && <div><b>Ingresos Brutos:</b> {b.iibb}</div>}
              {b.inicio && <div><b>Inicio de actividades:</b> {b.inicio}</div>}
            </div>
          </div>
          {prueba && <div className="a4-prueba">HOJA DE PRUEBA</div>}

          {/* Receptor */}
          <div className="a4-box a4-cli">
            <div><b>Apellido y nombre / Razón social:</b> {s.customer_name || "Consumidor final"}</div>
            <div><b>CUIT / DNI:</b> {s.customer_doc || "—"}</div>
            <div><b>Condición frente al IVA:</b> Consumidor final</div>
            <div><b>Domicilio:</b> {s.customer_address || "—"}</div>
            <div><b>Condición de venta:</b> {pago}</div>
            <div><b>Lista:</b> {s.price_list === "wholesale" ? "Mayorista" : "Minorista"}{s.seller_name ? ` · Atendió: ${s.seller_name}` : ""}</div>
          </div>

          {/* Detalle */}
          <table className="a4-tabla">
            <thead>
              <tr><th style={{ width: "13%" }}>Código</th><th>Producto / Servicio</th><th className="n" style={{ width: "9%" }}>Cant.</th>
                  <th className="n" style={{ width: "15%" }}>Precio unit.</th><th className="n" style={{ width: "16%" }}>Subtotal</th></tr>
            </thead>
            <tbody>
              {s.items.map((it, i) => (
                <tr key={i}><td>{it.rapido ? "Rápido" : it.code || "—"}</td><td>{it.name}{it.rapido && <small> (artículo rápido)</small>}</td><td className="n">{it.quantity}</td>
                    <td className="n">{money(it.unit_price)}</td><td className="n">{money(it.subtotal)}</td></tr>
              ))}
            </tbody>
          </table>

          {/* Totales */}
          <div className="a4-pie">
            <div className="a4-notas">
              <div>{s.items.reduce((n, i) => n + i.quantity, 0)} unidades · {s.items.length} {s.items.length === 1 ? "producto" : "productos"}</div>
              {b.footer && <div style={{ whiteSpace: "pre-line", marginTop: 4 }}>{b.footer}</div>}
            </div>
            <div className="a4-totales">
              <div className="r"><span>Subtotal:</span><b>{money(s.subtotal)}</b></div>
              {s.discount > 0 && <div className="r"><span>{discountLabel(s.subtotal, s.discount)}:</span><b>- {money(s.discount)}</b></div>}
              <div className="r tot"><span>Importe total:</span><b>{money(s.total)}</b></div>
            </div>
          </div>
          <div className="a4-legal">DOCUMENTO NO VÁLIDO COMO FACTURA · Comprobante interno de venta N° {numero}</div>
        </div>
      ))}
    </>
  );
}

const A4_CSS = `
  @page { size: A4; margin: 12mm; }
  html, body { background: #fff !important; color: #000 !important; }
  .a4 { position: relative; width: 186mm; margin: 0 auto; font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; color: #000; line-height: 1.35; }
  .a4 * { color: #000; }
  .a4 + .a4 { break-before: page; page-break-before: always; }
  .a4-copia { text-align: center; font-weight: 700; font-size: 10pt; border: 1px solid #000; border-bottom: 0; padding: 2px; letter-spacing: .1em; }
  .a4-head { display: grid; grid-template-columns: 1fr 22mm 1fr; border: 1px solid #000; }
  .a4-emisor, .a4-comp { padding: 3mm 4mm; }
  .a4-razon { font-size: 15pt; font-weight: 800; text-transform: uppercase; margin-bottom: 2mm; }
  .a4-tit { font-size: 13pt; font-weight: 800; margin-bottom: 2mm; }
  .a4-letra { border-left: 1px solid #000; border-right: 1px solid #000; text-align: center; padding-top: 2mm; }
  .a4-letra .x { font-size: 30pt; font-weight: 800; border: 2px solid #000; width: 14mm; margin: 0 auto 1mm; line-height: 1.15; }
  .a4-letra small { font-size: 6.5pt; font-weight: 700; display: block; line-height: 1.2; }
  .a4-muted { font-size: 9pt; margin-top: 1mm; }
  .a4-box { border: 1px solid #000; border-top: 0; padding: 2.5mm 4mm; }
  .a4-cli { display: grid; grid-template-columns: 1fr 1fr; gap: 1mm 6mm; }
  .a4-tabla { width: 100%; border-collapse: collapse; margin-top: 3mm; }
  .a4-tabla th { background: #e5e7eb; border: 1px solid #000; padding: 1.5mm 2mm; text-align: left; font-size: 9.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .a4-tabla td { border-bottom: 1px solid #bbb; padding: 1.5mm 2mm; vertical-align: top; }
  .a4-tabla .n { text-align: right; white-space: nowrap; }
  .a4-tabla tr { break-inside: avoid; }
  .a4-pie { display: grid; grid-template-columns: 1fr 70mm; gap: 6mm; margin-top: 4mm; break-inside: avoid; }
  .a4-notas { font-size: 9.5pt; }
  .a4-totales { border: 1px solid #000; padding: 2mm 4mm; }
  .a4-totales .r { display: flex; justify-content: space-between; padding: 1mm 0; }
  .a4-totales .tot { border-top: 1px solid #000; margin-top: 1mm; padding-top: 2mm; font-size: 13pt; }
  .a4-legal { margin-top: 6mm; text-align: center; font-weight: 800; font-size: 10pt; border-top: 1px solid #000; padding-top: 2mm; letter-spacing: .03em; }
  .a4-prueba { border: 2px solid #000; text-align: center; font-weight: 800; padding: 2mm; margin-top: 2mm; }
  .a4-anulada { position: absolute; top: 90mm; left: 0; right: 0; text-align: center; font-size: 70pt; font-weight: 900; opacity: .12; transform: rotate(-20deg); pointer-events: none; }
  .a4-bar { position: sticky; top: 0; display: flex; justify-content: center; gap: 8px; padding: 10px; background: #f3f4f6; border-bottom: 1px solid #e5e7eb; font-family: system-ui, sans-serif; z-index: 2; }
  .a4-bar button { padding: 8px 16px; border-radius: 8px; border: 1px solid #1c5799; background: #1c5799; color: #fff !important; font-weight: 700; cursor: pointer; font-size: 14px; }
  .a4-bar button.ghost { background: #fff; color: #444 !important; border-color: #e5e7eb; }
  @media screen { html, body { background: #e5e7eb !important; min-height: 100%; } .a4 { background: #fff; padding: 12mm; width: 210mm; min-height: 297mm; box-sizing: border-box; margin: 16px auto; box-shadow: 0 4px 16px rgba(0,0,0,.12); } }
  @media print { .a4-bar { display: none !important; } }
`;
