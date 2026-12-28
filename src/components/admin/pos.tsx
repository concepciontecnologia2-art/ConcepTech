"use client";
// ═══════════════════════════════════════════════════════════════════
// PIEZAS DE CAJA Y VENTAS
// Las usan /admin/ventas (cualquier usuario) y /admin/caja (solo admin).
// ═══════════════════════════════════════════════════════════════════
import { metodoLabel } from "@/lib/metodos";
import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useConfig } from "@/components/admin/useConfig";
import { openWa } from "@/lib/whatsapp";
import CustomerPicker, { type PickedCustomer } from "@/components/admin/CustomerPicker";
import { toWhatsApp, fmtPhone } from "@/lib/phone";
import { ticketPdf } from "@/lib/ticketPdf";
import { discountLabel } from "@/lib/descuento";
import { Slot } from "@/components/Slot";

export const fmt = (n: number) => {
  const v = n || 0;
  const dec = Number.isInteger(Math.round(v * 100) / 100) ? 0 : 2;
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
};
export const fmtTime = (s: string) => new Date(s).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
// Día + hora corto (24 h): "Hoy 11:45", "Ayer 21:11" o "16/11 20:57"
const AR = "America/Argentina/Tucuman";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: AR });
export const fmtWhen = (s: string) => {
  const d = new Date(s);
  const hora = d.toLocaleTimeString("es-AR", { timeZone: AR, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const k = dayKey(d), hoy = dayKey(new Date()), ayer = dayKey(new Date(Date.now() - 864e5));
  if (k === hoy) return `Hoy ${hora}`;
  if (k === ayer) return `Ayer ${hora}`;
  return `${d.toLocaleDateString("es-AR", { timeZone: AR, day: "2-digit", month: "2-digit" })} ${hora}`;
};
export const fmtDateTime = (s: string) =>
  new Date(s).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const r2 = (n: number) => Math.round(n * 100) / 100;
// Acepta "1500", "1.500", "1.500,50", "1500,5" y "10.5"
export const parseNum = (s: string) => {
  let t = String(s).trim().replace(/[\s$]/g, "");
  if (!t) return 0;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
};

export type Product = {
  id: number; name: string; sku: string | null; image_url: string | null; available: boolean;
  stock_quantity: number; price_retail: number; price_wholesale: number; category_name: string;
  quick?: boolean;   // "Artículo rápido": no está cargado en el sistema (id negativo, no toca stock)
};
const QUICK_STOCK = 9999;

// ─── Cantidad en el carrito ─────────────────────────────────────────
// Se puede borrar el número para escribir otro (antes volvía a 1 al instante).
// Al tocarlo se selecciona, así se escribe encima. Si queda vacío, vuelve a la cantidad anterior.
// Enter vuelve al buscador.
function QtyInput({ value, max, onChange, onDone }: { value: number; max: number; onChange: (n: number) => void; onDone: () => void }) {
  const [txt, setTxt] = useState(String(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setTxt(String(value)); }, [value, editing]);
  return (
    <input value={editing ? txt : String(value)} inputMode="numeric" aria-label="Cantidad"
      title={`Máximo ${max} (stock)`}
      onFocus={(e) => { setEditing(true); setTxt(String(value)); e.currentTarget.select(); }}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, "").slice(0, 5);
        setTxt(t);
        const n = parseInt(t, 10);
        if (n > 0) onChange(n);           // se actualiza el total mientras se escribe (sin pasar del stock)
      }}
      onBlur={() => { setEditing(false); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.currentTarget.blur(); onDone(); } }} />
  );
}

// ─── Artículo rápido (F10, como el programa anterior) ───────────────
// Para vender algo que no está cargado: nombre, precio y cantidad. No descuenta stock.
function QuickItem({ onAdd, onClose }: { onAdd: (name: string, price: number, qty: number) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("1");
  const [err, setErr] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.replace(/\s+/g, " ").trim();
    const pr = parseNum(price), q = parseInt(qty, 10);
    if (!n) return setErr("Escribí qué es");
    if (!(pr > 0)) return setErr("Poné el precio");
    if (!(q > 0) || q > 9999) return setErr("Cantidad inválida");
    onAdd(n.slice(0, 120), r2(pr), q);
  };
  return (
    <Modal onClose={onClose}>
      <form onSubmit={submit} style={{ maxWidth: 420 }}>
        <h3 style={{ fontSize: 18, fontWeight: 800 }}>Artículo rápido</h3>
        <p style={{ fontSize: 13, color: "#667085", margin: "3px 0 14px" }}>Para vender algo que no está cargado en el sistema. Queda en la venta y en el ticket, pero no descuenta stock.</p>
        <label style={label}>DESCRIPCIÓN</label>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Ej: Cable USB genérico" style={{ ...inp, marginBottom: 10 }} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 110px", gap: 10 }}>
          <div><label style={label}>PRECIO UNITARIO ($)</label>
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="0" style={inp} /></div>
          <div><label style={label}>CANTIDAD</label>
            <input value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" style={inp} /></div>
        </div>
        {err && <p style={{ color: "#b91c1c", fontSize: 13, fontWeight: 600, marginTop: 8 }}>{err}</p>}
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <button type="button" onClick={onClose} style={{ ...btn("gray"), padding: "11px 16px" }}>Cancelar</button>
          <button type="submit" style={{ ...btn("primary"), flex: 1, padding: "11px 16px", fontWeight: 800 }}>Agregar a la venta <span style={{ fontSize: 11, opacity: .8 }}>Enter</span></button>
        </div>
      </form>
    </Modal>
  );
}
// Precio editable de una línea del carrito. El total se actualiza mientras se escribe.
function PriceInput({ value, edited, onCommit, onDone }: { value: number; edited: boolean; onCommit: (n: number | undefined) => void; onDone: () => void }) {
  const [draft, setDraft] = useState(String(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setDraft(String(value)); }, [value, focus]);
  return (
    <input className={`cart-pin${edited ? " edited" : ""}`} value={draft} inputMode="decimal" aria-label="Precio unitario"
      title={edited ? "Precio editado a mano" : "Tocá para cambiar el precio"}
      onFocus={(e) => { setFocus(true); e.target.select(); }}
      onChange={(e) => { setDraft(e.target.value); const n = parseNum(e.target.value); if (n > 0) onCommit(n); }}
      onBlur={() => { setFocus(false); if (!(parseNum(draft) > 0)) onCommit(undefined); }}
      onKeyDown={(e) => { if (e.key === "Enter") { (e.target as HTMLInputElement).blur(); onDone(); } }} />
  );
}
// list = lista de precios propia de esta línea (si no hay, sigue la lista general de la venta)
// price = precio editado a mano (si no hay, se usa el de la lista)
export type CartLine = { product: Product; quantity: number; list?: "retail" | "wholesale"; price?: number };
export type Summary = {
  session: { id: number; opened_at: string; opening_amount: number; status: string; closed_at?: string;
             counted_cash: number | null; difference: number | null; notes: string | null };
  sales_count: number; voided_count: number; sales_total: number; discount_total: number;
  cash_sales: number; transfer_sales: number; cash_in: number; cash_out: number;
  transfer_in: number; transfer_out: number; expected_cash: number; expected_transfer: number;
};
export type Sale = {
  id: number; status: "completed" | "voided"; created_at: string; total: number; subtotal: number; discount: number;
  price_list: string; void_reason: string | null; customer_name: string | null; seller_name?: string | null;
  wa_sent_at?: string | null; wa_sent_to?: string | null;   // ticket ya mandado por WhatsApp (SQL 17)
  notes?: string | null;   // ej. "Se anuló 1 × Funda… (motivo)"
  customer_id?: number | null; session_status?: string | null;
  items: { id?: number; name: string; quantity: number; unit_price: number; subtotal: number }[];
  payments: { method: "cash" | "transfer"; amount: number }[];
};
export type Movement = { id: number; type: "income" | "expense"; method: "cash" | "transfer"; amount: number; reason: string; created_at: string };
type PayMode = "cash" | "transfer" | "mixed";

export const api = async (url: string, opts: RequestInit = {}) => {
  const res = await fetch(url, {
    credentials: "include",
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
};

/** La caja es una sola para todo el negocio y se usa desde varias compus y celulares.
 *  Este hook vuelve a preguntar su estado: al volver a la pantalla, al recuperar internet y cada tanto
 *  (cada 15 s si la ve cerrada, para que se abra sola cuando la abren en otro lado; cada 60 s si está abierta).
 *  Solo mientras la pantalla está a la vista, para no gastar consultas de más. */
export function useCajaSync(reload: () => void, isOpen: boolean | undefined) {
  useEffect(() => {
    const again = () => { if (!document.hidden) reload(); };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    window.addEventListener("online", again);
    const t = setInterval(again, isOpen ? 60_000 : 15_000);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
      window.removeEventListener("online", again);
      clearInterval(t);
    };
  }, [reload, isOpen]);
}

// Búsqueda de productos para el mostrador: si en 6 s no contesta, corta y prueba una vez más
// (una conexión trabada no deja la pantalla en "Buscando…" para siempre).
async function searchProducts(term: string): Promise<Product[]> {
  const once = async () => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try { return await api(`/api/pos/products?q=${encodeURIComponent(term)}`, { signal: ctl.signal, cache: "no-store" }); }
    finally { clearTimeout(t); }
  };
  try { return await once(); }
  catch (e: any) { if (/No autorizado/.test(e?.message || "")) throw e; return await once(); }
}

// ─── Estilos compartidos (mismo look que el panel admin) ────────────
export const card = { background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: 13, padding: "16px 18px" };
export const inp = { width: "100%", padding: "10px 12px", background: "#ffffff", border: "1px solid #e5e7eb", borderRadius: 8, color: "#1a1a1a", fontSize: 14, fontFamily: "inherit", outline: "none" } as const;
export const label = { fontSize: 11, color: "#444", display: "block", marginBottom: 5, fontWeight: 600 } as const;
export const btn = (v: "cyan" | "red" | "green" | "amber" | "gray" | "primary") => {
  const base = { padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600 as const, cursor: "pointer" as const, fontFamily: "inherit" };
  if (v === "primary") return { ...base, background: "#00B4D8", color: "#fff", border: "1px solid #00B4D8" };
  if (v === "cyan") return { ...base, background: "rgba(0,180,216,.1)", color: "#0891b2", border: "1px solid rgba(0,180,216,.3)" };
  if (v === "red") return { ...base, background: "rgba(239,68,68,.1)", color: "#ef4444", border: "1px solid rgba(239,68,68,.3)" };
  if (v === "green") return { ...base, background: "rgba(16,185,129,.1)", color: "#059669", border: "1px solid rgba(16,185,129,.3)" };
  if (v === "amber") return { ...base, background: "rgba(245,158,11,.1)", color: "#d97706", border: "1px solid rgba(245,158,11,.3)" };
  return { ...base, background: "#f3f4f6", color: "#444", border: "1px solid #e5e7eb" };
};
export const seg = (active: boolean) => ({
  flex: 1, padding: "9px 8px", borderRadius: 8, fontSize: 13, fontWeight: 600 as const, cursor: "pointer" as const, fontFamily: "inherit",
  border: `1px solid ${active ? "rgba(0,180,216,.5)" : "#e5e7eb"}`, background: active ? "rgba(0,180,216,.12)" : "#fff", color: active ? "#0891b2" : "#666",
});

export function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  // Se dibuja directo en <body> para quedar por encima del menú fijo
  return createPortal(
    <div className="caja mo" onClick={onClose}>
      <div className="mb" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>,
    document.body
  );
}

// ─── Ticket (80 mm) ─────────────────────────────────────────────────
// En la compu se imprime desde un marco oculto: no abre ventanas nuevas ni lo frena el bloqueador de pop-ups.
// En celular/tablet (iPhone sobre todo) el navegador ignora imprimir desde un marco oculto
// y el botón parecía no hacer nada: ahí se abre el ticket en otra pestaña, con su botón
// "Imprimir" (desde ahí también se puede guardar como PDF o compartir).
// formato: "ticket" (rollo) o "a4" (hoja estilo factura). Sin formato: el de Configuración.
export function printTicket(saleId: number, formato?: "ticket" | "a4") {
  const fq = formato ? `formato=${formato}` : "";
  const touch = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);   // iPad nuevo
  if (touch) {
    const url = `/ticket/${saleId}${fq ? `?${fq}` : ""}`;
    const w = window.open(url, "_blank");
    if (!w) window.location.href = url;   // si bloqueó la pestaña nueva, se abre en la misma
    return;
  }
  document.getElementById("ticket-frame")?.remove();
  const f = document.createElement("iframe");
  f.id = "ticket-frame";
  f.title = "Ticket";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  f.src = `/ticket/${saleId}?imprimir=1${fq ? `&${fq}` : ""}`;
  document.body.appendChild(f);
}

// ─── Ticket por WhatsApp (por si falla la impresora) ───────────────
type TicketData = {
  sale: { id: number; status: string; created_at: string; total: number; subtotal: number; discount: number; customer_phone: string | null;
          price_list?: string | null; customer_name?: string | null; customer_address?: string | null;
          items: { name: string; quantity: number; unit_price: number; subtotal: number }[];
          payments: { method: "cash" | "transfer"; amount: number }[] };
  business: { name: string; footer: string; address?: string; phone?: string; header?: string };
  share_key: string | null;
};
function ticketMessage(d: TicketData) {
  const s = d.sale, dt = new Date(s.created_at);
  const when = `${dt.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" })} ${dt.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
  const items = s.items.map((i) => i.quantity > 1
    ? `• ${i.quantity} x ${i.name}\n   ${fmt(i.unit_price)} c/u — *${fmt(i.subtotal)}*`
    : `• 1 x ${i.name} — *${fmt(i.subtotal)}*`).join("\n");   // siempre con la cantidad, también cuando es 1
  const pays = s.payments.map((p) => `${metodoLabel(p.method)} ${fmt(p.amount)}`).join(" + ");
  const link = d.share_key ? `\n\nVer el comprobante: ${window.location.origin}/ticket/${s.id}?k=${d.share_key}` : "";
  return [
    `*${d.business.name}*`,
    `Comprobante de compra N° ${String(s.id).padStart(6, "0")} · ${when}`,
    s.status === "voided" ? "*VENTA ANULADA*" : "",
    "",
    items,
    "",
    s.discount > 0 ? `Subtotal: ${fmt(s.subtotal)}\n${discountLabel(s.subtotal, s.discount)}: -${fmt(s.discount)}` : "",
    `*TOTAL: ${fmt(s.total)}*`,
    pays ? `Pago: ${pays}` : "",
  ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n") + link + `\n\n${d.business.footer || "¡Gracias por su compra!"}\n_Comprobante no válido como factura_`;
}

// Números a los que se mandaron tickets (en esta compu), para elegirlos rápido
type Contact = { phone: string; name: string | null; customer_id?: number | null };
const RECENT_KEY = "ct_wa_recientes";
const readRecent = (): Contact[] => { try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const saveRecent = (c: Contact) => {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([c, ...readRecent().filter((x) => x.phone !== c.phone)].slice(0, 40))); } catch {}
};
const digits = (s: string) => s.replace(/\D/g, "");

// Ventana de confirmación antes de cobrar: Enter confirma, Esc vuelve a la venta
function ConfirmCharge(p: {
  sendWa: boolean; total: number; subtotal: number; discount: number; discLabel: string;
  lines: number; units: number; customer: string; priceList: string;
  cash: number; transfer: number; change: number | null; print: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus();
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); p.onCancel(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pago = p.cash > 0 && p.transfer > 0 ? `Mixto: efectivo ${fmt(p.cash)} + transferencia ${fmt(p.transfer)}`
    : p.transfer > 0 ? "Transferencia" : "Efectivo";
  const row = (k: string, v: React.ReactNode, color?: string) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0", borderBottom: "1px solid #f2f4f7", fontSize: 14 }}>
      <span style={{ color: "#667085" }}>{k}</span><b style={{ textAlign: "right", color }}>{v}</b>
    </div>
  );
  return createPortal(
    <div className="caja mo" onClick={p.onCancel} role="dialog" aria-modal="true" aria-label="Confirmar cobro">
      <div className="mb" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <p style={{ fontSize: 13, fontWeight: 700, color: "#667085", textTransform: "uppercase", letterSpacing: ".04em" }}>Confirmar cobro</p>
        <p style={{ fontSize: 34, fontWeight: 800, margin: "4px 0 12px", color: "#16a34a" }}>{fmt(p.total)}</p>
        {row("Productos", `${p.lines} ${p.lines === 1 ? "artículo" : "artículos"} · ${p.units} u.`)}
        {row("Cliente", p.customer)}
        {row("Precios", p.priceList)}
        {p.discount > 0 && row("Subtotal", fmt(p.subtotal))}
        {p.discount > 0 && row(p.discLabel, `− ${fmt(p.discount)}`, "#d97706")}
        {row("Forma de pago", pago)}
        {p.change !== null && p.change > 0 && row("Vuelto", fmt(p.change), "#059669")}
        <p style={{ fontSize: 12, color: "#667085", marginTop: 10 }}>
          {p.sendWa ? "Se imprime el ticket y después se abre la ventana para mandarlo por WhatsApp." : "Se imprime el ticket."}
        </p>
        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <button onClick={p.onCancel} style={{ ...btn("gray"), flex: "0 0 auto", padding: "11px 16px" }}>Volver <span style={{ fontSize: 11, opacity: .6 }}>Esc</span></button>
          <button ref={okRef} onClick={p.onConfirm}
            style={{ ...btn("primary"), flex: 1, padding: "11px 16px", fontSize: 15, fontWeight: 800, background: "#16a34a", borderColor: "#16a34a" }}>
            Confirmar cobro <span style={{ fontSize: 11, opacity: .8 }}>Enter</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Ventana para mandar el ticket al WhatsApp del cliente.
 *  Recuerda los números: los de esta compu y los clientes guardados (con nombre). */
export function ShareTicket({ saleId, onClose, afterSale = false, onSent }: { saleId: number; onClose: () => void; afterSale?: boolean; onSent?: (saleId: number) => void }) {
  const waMode = useConfig().config.wa_mode;   // Configuración → Ventas → WhatsApp en la compu
  const [data, setData] = useState<TicketData | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [pdfNote, setPdfNote] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Contact | null>(null);
  const [found, setFound] = useState<Contact[]>([]);
  const [recent] = useState<Contact[]>(() => readRecent());
  const [err, setErr] = useState("");
  useEffect(() => {
    api(`/api/pos/sales/${saleId}`).then((d: TicketData) => {
      setData(d);
      // El PDF se arma apenas llegan los datos, así al tocar "PDF" se comparte en el mismo clic
      ticketPdf(d).then((blob) => setPdf(new File([blob], `ticket-${String(saleId).padStart(6, "0")}.pdf`, { type: "application/pdf" })))
        .catch((e) => { console.error("[ticket-pdf] error al armar el PDF", e); setPdfNote("No se pudo armar el PDF del ticket. Podés mandarlo por WhatsApp como mensaje o imprimirlo."); });
      if (d.sale.customer_phone) {
        setPhone(fmtPhone(d.sale.customer_phone));
        setPicked({ phone: d.sale.customer_phone, name: d.sale.customer_name || null });
      }
    }).catch((e) => setErr(e.message));
  }, [saleId]);

  // Buscar entre los clientes guardados por nombre o por número
  const q = phone.trim();
  useEffect(() => {
    if (picked || q.length < 3) { setFound([]); return; }
    // Con un número completo se busca por los últimos 8 dígitos (así encuentra "03865 15 …" guardado como 549…)
    const full = toWhatsApp(q);
    const term = full ? full.slice(-8) : /\d/.test(q) ? digits(q).replace(/^0/, "").slice(-8) : q;
    const t = setTimeout(() => {
      api(`/api/crm/customers?limit=12&q=${encodeURIComponent(term)}`)
        .then((rows: any[]) => setFound(rows.filter((r) => r.phone).slice(0, 6).map((r) => ({ phone: r.phone, name: r.name, customer_id: r.id }))))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [q, picked]);

  const num = toWhatsApp(phone);
  const valid = !!num;
  const qd = digits(q);
  const recentShown = picked ? [] : recent.filter((c) => !q || (qd ? c.phone.includes(qd.replace(/^0/, "")) : (c.name || "").toLowerCase().includes(q.toLowerCase()))).slice(0, 6);
  const suggestions = [...found, ...recentShown.filter((r) => !found.some((f) => f.phone === r.phone))].slice(0, 8);
  const known = !!picked || found.some((f) => f.phone === num) || recent.some((r) => r.phone === num && r.name);

  const choose = (c: Contact) => { setPicked(c); setPhone(fmtPhone(c.phone)); setName(c.name || ""); };

  const remember = () => {
    if (!num) return;
    const who = picked?.name || name.trim() || null;
    saveRecent({ phone: num, name: who, customer_id: picked?.customer_id ?? null });
    onSent?.(saleId);   // la venta queda como "✓ Enviado"
    api(`/api/pos/sales/${saleId}/share`, {
      method: "POST",
      body: JSON.stringify({ phone: num, name: picked ? null : name.trim() || null, customer_id: picked?.customer_id ?? null }),
    }).catch(() => {});
  };

  // Mandar el PDF:
  //  • Celular: se abre "Compartir" y se elige WhatsApp.
  //  • Computadora: se descarga el PDF y se abre el chat de WhatsApp para adjuntarlo.
  //    (El "Compartir" de Windows muchas veces no muestra WhatsApp o se cierra solo,
  //    y parecía que el botón no hacía nada.)
  const sendPdf = async () => {
    const log = (...a: any[]) => console.log("[ticket-pdf]", ...a);
    log("click", { venta: saleId, datos: !!data, pdfListo: !!pdf, pdfBytes: pdf?.size, numero: num || "(sin número)", navegador: navigator.userAgent });
    if (!data) { log("todavía no llegaron los datos de la venta"); setPdfNote("Todavía se están cargando los datos de la venta. Probá de nuevo en un segundo."); return; }
    let file = pdf;
    if (!file) {
      // El PDF no se había armado: se intenta de nuevo ahora y se muestra el error si falla
      log("el PDF no estaba listo, armándolo ahora…");
      try {
        const blob = await ticketPdf(data);
        file = new File([blob], `ticket-${String(saleId).padStart(6, "0")}.pdf`, { type: "application/pdf" });
        setPdf(file); log("PDF armado", file.size, "bytes");
      } catch (e: any) {
        console.error("[ticket-pdf] error al armar el PDF", e);
        setPdfNote(`No se pudo armar el PDF: ${e?.message || e}`);
        return;
      }
    }
    const pdfFile = file;
    const text = `Comprobante de compra N° ${String(saleId).padStart(6, "0")} – ${data.business.name}`;
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    const isPhone = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    log("¿celular?", isPhone, "¿puede compartir archivos?", !!nav.canShare?.({ files: [pdfFile] }));
    if (isPhone && nav.canShare?.({ files: [pdfFile] })) {
      try { log("abriendo Compartir…"); await navigator.share({ files: [pdfFile], title: text, text }); log("compartido OK"); remember(); onClose(); return; }
      catch (e: any) { log("Compartir falló:", e?.name, e?.message); if (e?.name === "AbortError") return; }
    }
    try {
      const url = URL.createObjectURL(pdfFile);
      const a = document.createElement("a"); a.href = url; a.download = pdfFile.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      log("descarga iniciada:", pdfFile.name);
    } catch (e: any) {
      console.error("[ticket-pdf] error al descargar", e);
      setPdfNote(`No se pudo descargar el PDF: ${e?.message || e}`);
      return;
    }
    if (num) {
      const ok = openWa(num, `¡Hola! Te envío el comprobante de tu compra (N° ${String(saleId).padStart(6, "0")}). Te lo adjunto en PDF.`, waMode);
      log("chat de WhatsApp", ok ? "abierto" : "bloqueado por el navegador: revisá el aviso de ventanas emergentes");
      remember();
      setPdfNote(`Se descargó ${pdfFile.name}. En el chat que se abrió, tocá el clip 📎 y adjuntalo.`);
    } else {
      setPdfNote(`Se descargó ${pdfFile.name}. Para mandarlo por WhatsApp, escribí el número arriba y tocá "PDF" de nuevo.`);
    }
  };

  const send = () => {
    if (!data || !num) return;
    // Se abre en el mismo clic (si no, el navegador lo bloquea)
    openWa(num, ticketMessage(data), waMode);   // app instalada o WhatsApp Web (Configuración → Ventas)
    remember();   // queda guardado (y el cliente se crea si se escribió el nombre) — no frena el envío si falla
    onClose();
  };

  return (
    <Modal onClose={onClose}>
      {afterSale && <div style={{ fontSize: 13, fontWeight: 700, color: "#059669", background: "rgba(16,185,129,.1)", border: "1px solid rgba(16,185,129,.3)", borderRadius: 8, padding: "7px 10px", marginBottom: 10 }}>✓ Venta #{saleId} cobrada{data ? ` · ${fmt(data.sale.total)}` : ""}</div>}
      <h3 style={{ fontSize: 17, fontWeight: 700 }}>Enviar ticket por WhatsApp</h3>
      <p style={{ fontSize: 13, color: "#666", marginTop: 4 }}>{afterSale ? "" : `Venta #${saleId}${data ? ` · ${fmt(data.sale.total)}` : ""}. `}Buscá el cliente o escribí su número.</p>
      {err && <p style={{ color: "#ef4444", fontSize: 13, marginTop: 8 }}>{err}</p>}

      <label style={{ ...label, marginTop: 14 }}>WHATSAPP O NOMBRE DEL CLIENTE</label>
      <div style={{ position: "relative" }}>
        <input style={{ ...inp, fontSize: 18, fontWeight: 700, letterSpacing: ".02em", paddingRight: picked ? 40 : 12 }} autoFocus inputMode="text" value={phone}
          onChange={(e) => { setPhone(e.target.value); setPicked(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { if (valid) send(); else if (suggestions[0]) choose(suggestions[0]); } }}
          placeholder="Ej: 3865 575938 o Juan" />
        {picked && <button onClick={() => { setPicked(null); setPhone(""); setName(""); }} aria-label="Borrar"
          style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: 0, background: "none", fontSize: 18, color: "#999", cursor: "pointer" }}>×</button>}
      </div>
      {picked?.name && <p style={{ fontSize: 13, marginTop: 6, color: "#059669", fontWeight: 600 }}>✓ {picked.name}</p>}

      {suggestions.length > 0 && (
        <div style={{ marginTop: 8, border: "1px solid #e5e7eb", borderRadius: 10, overflow: "hidden" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#98a2b3", padding: "6px 12px", background: "#fafbfc" }}>{q ? "COINCIDEN" : "ÚLTIMOS ENVIADOS"}</div>
          {suggestions.map((c) => (
            <button key={c.phone} onClick={() => choose(c)}
              style={{ display: "flex", justifyContent: "space-between", gap: 10, width: "100%", padding: "9px 12px", border: 0, borderTop: "1px solid #f2f4f7", background: "#fff", cursor: "pointer", fontFamily: "inherit", fontSize: 14, textAlign: "left" }}>
              <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name || "Sin nombre"}</span>
              <span style={{ color: "#667085", whiteSpace: "nowrap" }}>{fmtPhone(c.phone)}</span>
            </button>
          ))}
        </div>
      )}

      {!picked && (
        <p style={{ fontSize: 12, marginTop: 6, color: phone && !valid && /\d{3}/.test(phone) ? "#ef4444" : "#888" }}>
          {phone && !valid && /\d{3}/.test(phone) ? "Número incompleto: va con característica (ej. 3865 575938)" : num ? `Se envía a +${num}` : "Con característica; acepta 0 y 15"}
        </p>
      )}

      {valid && !known && (
        <>
          <label style={{ ...label, marginTop: 12 }}>NOMBRE <span style={{ fontWeight: 500, color: "#999" }}>(opcional · lo guarda como cliente)</span></label>
          <input style={inp} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") send(); }} placeholder="Ej: Juan Pérez" />
        </>
      )}

      {pdfNote && <p style={{ fontSize: 12, marginTop: 10, padding: "8px 10px", borderRadius: 8, background: "#eff6ff", color: "#1d4ed8" }}>{pdfNote}</p>}

      <div style={{ display: "flex", gap: 8, marginTop: 16, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button onClick={onClose} style={btn("gray")}>{afterSale ? "No enviar" : "Cancelar"}</button>
        <button onClick={sendPdf} disabled={!data} title="Descarga el ticket en PDF y abre el chat para adjuntarlo"
          style={{ ...btn("gray"), fontWeight: 700, opacity: data ? 1 : 0.5 }}>
          📄 PDF
        </button>
        <button onClick={send} disabled={!data || !valid}
          style={{ ...btn("primary"), background: "#25D366", borderColor: "#25D366", opacity: !data || !valid ? 0.5 : 1 }}>
          Enviar por WhatsApp
        </button>
      </div>
    </Modal>
  );
}

// Imprimir el ticket al cobrar: arranca como diga Configuración → Ventas (para todo el negocio).
// El botón "Imprimir: Sí/No" lo cambia solo mientras se está en la pantalla.

export function Row({ k, v, strong, color }: { k: string; v: string; strong?: boolean; color?: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontSize: strong ? 15 : 13, fontWeight: strong ? 700 : 500, color: color || "#1a1a1a" }}>
      <span style={{ color: strong ? "#1a1a1a" : "#666" }}>{k}</span><span>{v}</span>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// APERTURA DE CAJA (cuando no hay una abierta) + historial
// ═══════════════════════════════════════════════════════════════════
export function OpenCash({ onOpened }: { onOpened: () => void }) {
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  useEffect(() => { api("/api/pos/sessions").then(setHistory).catch(() => {}); }, []);

  const open = async () => {
    setBusy(true); setErr("");
    try {
      await api("/api/pos/session", { method: "POST", body: JSON.stringify({ opening_amount: parseNum(amount) }) });
      onOpened();
    } catch (e: any) {
      // Ya la abrieron desde otra compu/celular: se muestra esa misma caja
      if (/ya hay una caja abierta/i.test(e.message || "")) { onOpened(); return; }
      setErr(e.message); setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ ...card, maxWidth: 440 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>La caja está cerrada</h2>
        <p style={{ fontSize: 13, color: "#666", marginBottom: 16 }}>Ingresá el efectivo con el que arranca el turno.</p>
        <label style={label}>EFECTIVO INICIAL</label>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === "Enter" && open()}
          inputMode="decimal" placeholder="0" autoFocus style={{ ...inp, fontSize: 18, fontWeight: 700 }} />
        {err && <p style={{ color: "#ef4444", fontSize: 12, marginTop: 8 }}>{err}</p>}
        <button onClick={open} disabled={busy} style={{ ...btn("primary"), width: "100%", marginTop: 14, padding: 12, fontSize: 14, opacity: busy ? .6 : 1 }}>
          {busy ? "Abriendo..." : "Abrir caja"}
        </button>
      </div>

      <div style={card}>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Últimos cierres de caja</h3>
        {history.length === 0 ? <p style={{ fontSize: 13, color: "#999" }}>Todavía no hay cierres.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="tbl">
              <thead><tr><th>Apertura</th><th>Cierre</th><th>Ventas</th><th>Total vendido</th><th>Efectivo esperado</th><th>Contado</th><th>Diferencia</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td>{fmtDateTime(h.opened_at)}</td>
                    <td>{fmtDateTime(h.closed_at)}</td>
                    <td>{h.sales_count}</td>
                    <td>{fmt(h.sales_total)}</td>
                    <td>{fmt(h.expected_cash)}</td>
                    <td>{fmt(h.counted_cash)}</td>
                    <td style={{ fontWeight: 700, color: h.difference === 0 ? "#059669" : h.difference > 0 ? "#d97706" : "#ef4444" }}>
                      {h.difference > 0 ? "+" : ""}{fmt(h.difference)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// PANTALLA DE VENTA
// ═══════════════════════════════════════════════════════════════════
export function SaleScreen({ onSold, pedidoId = null, onPedidoDone }: {
  onSold: () => void;
  /** Pedido web a pasar a venta (Tienda web → Pedidos → "Armar venta") */
  pedidoId?: number | null; onPedidoDone?: () => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState(false);   // la búsqueda falló (conexión), no es que no exista
  const [retryN, setRetryN] = useState(0);              // para el botón "Reintentar"
  const [hi, setHi] = useState(0);
  const [cart, setCart] = useState<CartLine[]>([]);
  const { config, loaded: cfgLoaded } = useConfig();   // valores por defecto: Configuración → Ventas
  const [priceList, setPriceList] = useState<"retail" | "wholesale">(config.pos_price_list);
  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [discMode, setDiscMode] = useState<"$" | "%">("$");
  const [discInput, setDiscInput] = useState("");
  const [payMode, setPayMode] = useState<PayMode>(config.pos_payment);
  const [received, setReceived] = useState("");
  const [transferPart, setTransferPart] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; saleId?: number } | null>(null);
  const [shareId, setShareId] = useState<number | null>(null);
  const [sentIds, setSentIds] = useState<Set<number>>(new Set());   // tickets ya mandados por WhatsApp
  // Al cobrar SIEMPRE se imprime el ticket (pedido del cliente: un solo botón, sin "Imprimir: Sí/No")
  const autoTicket = true;
  const [lastAdded, setLastAdded] = useState<number | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const quickSeq = useRef(0);
  // Venta armada desde un pedido web: al cobrar, el pedido queda Completado y pagado
  const [pedido, setPedido] = useState<{ id: number; customer_name: string; total: number; missing: string[]; changed: string[] } | null>(null);
  const [pedidoErr, setPedidoErr] = useState("");
  const cartRef = useRef<HTMLDivElement>(null);
  // Cuando llega (o cambia) la configuración, se aplican sus valores si la venta todavía está vacía
  const cartEmpty = cart.length === 0;
  useEffect(() => {
    if (!cfgLoaded) return;
    if (cartEmpty) { setPriceList(config.pos_price_list); setPayMode(config.pos_payment); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfgLoaded, config.pos_print, config.pos_price_list, config.pos_payment]);
  const searchRef = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);

  // Pedido web → se cargan sus productos, el cliente y la lista de precios (una vez por pedido)
  const pedidoCargado = useRef<number | null>(null);
  useEffect(() => {
    if (!pedidoId || !cfgLoaded || pedidoCargado.current === pedidoId) return;
    pedidoCargado.current = pedidoId;
    setPedidoErr("");
    api(`/api/orders/${pedidoId}/venta`).then((d) => {
      if (cart.length && !confirm(`Hay una venta a medio cargar. ¿Reemplazarla por el pedido web #${d.order.id}?`)) {
        onPedidoDone?.(); return;
      }
      const list: "retail" | "wholesale" = d.order.sale_type === "wholesale" ? "wholesale" : "retail";
      const lines: CartLine[] = d.lines.map((l: any) => ({ product: l.product, quantity: l.quantity }));
      // Si el precio cambió desde que se hizo el pedido, se avisa (la venta usa el precio de hoy)
      const changed = d.lines
        .filter((l: any) => l.order_price && Math.abs((list === "wholesale" ? l.product.price_wholesale : l.product.price_retail) - l.order_price) > 0.009)
        .map((l: any) => l.product.name);
      setCart(lines);
      setPriceList(list);
      setCustomer(d.customer ? { id: d.customer.id, name: d.customer.name, phone: d.customer.phone, customer_type: d.customer.customer_type } : null);
      setDiscInput(""); setReceived(""); setTransferPart("");
      setPedido({ id: d.order.id, customer_name: d.order.customer_name, total: d.order.total, missing: d.missing || [], changed });
      setMsg(null);
    }).catch((e) => { setPedidoErr(e.message); onPedidoDone?.(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoId, cfgLoaded]);
  // BORRADOR DE LA VENTA: lo cargado se guarda en este navegador, así al ir a otra sección (o recargar,
  // o cerrarse la pestaña) no se pierde. Se borra al cobrar o al vaciar la venta. Dura 12 horas.
  const DRAFT_KEY = "pos_sale_draft_v1";
  const [draftReady, setDraftReady] = useState(false);
  const [recovered, setRecovered] = useState(0);   // cantidad de productos recuperados (para avisar)
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (d && Array.isArray(d.cart) && d.cart.length && Date.now() - (d.at || 0) < 12 * 3600 * 1000) {
        setCart(d.cart);
        if (d.priceList === "retail" || d.priceList === "wholesale") setPriceList(d.priceList);
        if (d.customer) setCustomer(d.customer);
        if (d.discMode === "$" || d.discMode === "%") setDiscMode(d.discMode);
        setDiscInput(d.discInput || ""); setPayMode(d.payMode || config.pos_payment);
        setReceived(d.received || ""); setTransferPart(d.transferPart || "");
        setRecovered(d.cart.length);
      } else localStorage.removeItem(DRAFT_KEY);
    } catch {}
    setDraftReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draftReady) return;
    try {
      if (!cart.length || pedido) localStorage.removeItem(DRAFT_KEY);   // la venta de un pedido web se arma de nuevo desde el pedido
      else localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), cart, priceList, customer, discMode, discInput, payMode, received, transferPart }));
    } catch {}
    if (!cart.length) setRecovered(0);
  }, [draftReady, cart, pedido, priceList, customer, discMode, discInput, payMode, received, transferPart]);
  const quitarPedido = () => { setPedido(null); setCart([]); setCustomer(null); onPedidoDone?.(); pedidoCargado.current = null; };
  // Después de agregar, la búsqueda queda escrita (y seleccionada) y la lista se oculta
  // para no tapar el carrito; Enter, ↓ o un clic la vuelven a mostrar.
  const [showRes, setShowRes] = useState(true);

  // Búsqueda con debounce
  useEffect(() => {
    const term = q.trim();
    const my = ++reqId.current;
    setSearchErr(false);
    if (!term) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const data = await searchProducts(term);
        if (my === reqId.current) { setResults(data); setHi(0); }
      } catch { if (my === reqId.current) { setResults([]); setSearchErr(true); } }
      finally { if (my === reqId.current) setSearching(false); }
    }, 220);
    return () => clearTimeout(t);
  }, [q, retryN]);

  const unitPrice = (p: Product) => (priceList === "wholesale" ? p.price_wholesale : p.price_retail);
  // Precio de una línea del carrito: el editado a mano, o el de su lista (propia o la general)
  const lineList = (l: CartLine): "retail" | "wholesale" => l.list ?? priceList;
  const listPriceOf = (p: Product, list: "retail" | "wholesale") => (list === "wholesale" ? p.price_wholesale : p.price_retail);
  const linePrice = (l: CartLine) => (l.product.quick ? l.product.price_retail : l.price ?? listPriceOf(l.product, lineList(l)));
  const setLineList = (id: number, list: "retail" | "wholesale") => {
    const l = cart.find((x) => x.product.id === id);
    if (l && !(listPriceOf(l.product, list) > 0)) {
      setMsg({ ok: false, text: `${l.product.name} no tiene precio ${list === "wholesale" ? "mayorista" : "minorista"} cargado` });
      return;
    }
    setMsg(null);
    setCart((c) => c.map((x) => (x.product.id === id ? { ...x, list, price: undefined } : x)));
  };
  const setLinePrice = (id: number, price: number | undefined) =>
    setCart((c) => c.map((x) => {
      if (x.product.id !== id) return x;
      // si queda igual al de la lista, no es un precio editado
      const same = price !== undefined && Math.abs(price - listPriceOf(x.product, x.list ?? priceList)) < 0.005;
      return { ...x, price: same ? undefined : price };
    }));
  // Lista general (botones de la derecha): se aplica a todo el carrito y borra lo elegido/editado por línea
  const changePriceList = (v: "retail" | "wholesale") => {
    setPriceList(v);
    setCart((c) => c.map((l) => ({ ...l, list: undefined, price: undefined })));
  };
  const inCart = (id: number) => cart.find((l) => l.product.id === id)?.quantity || 0;

  const addQuick = (name: string, price: number, qty: number) => {
    const id = -(++quickSeq.current);
    const p: Product = { id, name, sku: null, image_url: null, available: true, stock_quantity: QUICK_STOCK,
      price_retail: price, price_wholesale: price, category_name: "Artículo rápido", quick: true };
    setCart((c) => [...c, { product: p, quantity: qty }]);
    setQuickOpen(false); setMsg(null); setLastAdded(id);
    setQ(""); setResults([]); setShowRes(true);   // limpia la búsqueda que no encontró nada
    setTimeout(() => searchRef.current?.focus(), 0);
  };

  const add = (p: Product) => {
    if (p.stock_quantity - inCart(p.id) <= 0) { setMsg({ ok: false, text: `Sin stock disponible de ${p.name}` }); return; }
    setMsg(null);
    setCart((c) => {
      const ex = c.find((l) => l.product.id === p.id);
      if (ex) return c.map((l) => (l.product.id === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      return [...c, { product: p, quantity: 1 }];
    });
    setShowRes(false);
    setLastAdded(p.id);
    searchRef.current?.focus();
    setTimeout(() => searchRef.current?.select(), 0);   // escribir algo nuevo reemplaza la búsqueda
  };

  // Al agregar un producto, la lista baja hasta ese renglón y lo resalta un momento
  useEffect(() => {
    if (lastAdded == null) return;
    const el = cartRef.current?.querySelector(`[data-pid="${lastAdded}"]`) as HTMLElement | null;
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const t = setTimeout(() => setLastAdded(null), 1200);
    return () => clearTimeout(t);
  }, [lastAdded, cart]);

  const setQty = (id: number, qty: number) =>
    setCart((c) => c.map((l) => (l.product.id === id ? { ...l, quantity: Math.max(1, Math.min(qty || 1, l.product.stock_quantity)) } : l)));
  const remove = (id: number) => setCart((c) => c.filter((l) => l.product.id !== id));

  // Totales
  const subtotal = r2(cart.reduce((s, l) => s + linePrice(l) * l.quantity, 0));
  const discRaw = parseNum(discInput);
  const discount = r2(Math.min(subtotal, Math.max(0, discMode === "%" ? (subtotal * discRaw) / 100 : discRaw)));
  const total = r2(subtotal - discount);
  const transferAmt = payMode === "transfer" ? total : payMode === "mixed" ? r2(Math.min(total, parseNum(transferPart))) : 0;
  const cashAmt = r2(total - transferAmt);
  const receivedNum = parseNum(received);
  const change = received && cashAmt > 0 ? r2(receivedNum - cashAmt) : null;
  const canCharge = cart.length > 0 && !busy && (change === null || change >= 0);

  const reset = () => {
    setQ(""); setResults([]); setShowRes(true);
    if (pedido) { setPedido(null); onPedidoDone?.(); }
    setCart([]); setDiscInput(""); setDiscMode("$"); setReceived(""); setTransferPart(""); setPayMode(config.pos_payment); setPriceList(config.pos_price_list); setCustomer(null);
  };
  // Cliente mayorista → pasa solo a lista mayorista
  const pickCustomer = (c: PickedCustomer | null) => {
    setCustomer(c);
    if (c?.customer_type === "wholesale") changePriceList("wholesale");
  };

  // Antes de cobrar se muestra una ventana de confirmación con el resumen de la venta.
  // null = cerrada · true/false = se va a cobrar enviando o sin enviar el ticket por WhatsApp
  const [confirmWa, setConfirmWa] = useState<boolean | null>(null);
  // Sin confirmación (Configuración → Ventas): cobra directo
  const askCharge = (sendWa = true) => { if (!canCharge) return; if (config.pos_confirm) setConfirmWa(sendWa); else charge(sendWa); };

  const charge = async (sendWa = true) => {
    setConfirmWa(null);
    if (!canCharge) return;
    setBusy(true); setMsg(null);
    const payments = [
      ...(cashAmt > 0 ? [{ method: "cash", amount: cashAmt }] : []),
      ...(transferAmt > 0 ? [{ method: "transfer", amount: transferAmt }] : []),
    ];
    try {
      const sale = await api("/api/pos/sales", {
        method: "POST",
        body: JSON.stringify({
          items: cart.map((l) => l.product.quick
            ? { quick: true, name: l.product.name, price: l.product.price_retail, quantity: l.quantity }
            : { product_id: l.product.id, quantity: l.quantity, price_list: lineList(l), ...(l.price !== undefined ? { price: l.price } : {}) }),
          price_list: priceList, discount, payments, customer_id: customer?.id ?? null,
          ...(pedido ? { pedido_id: pedido.id } : {}),
        }),
      });
      const vuelto = change && change > 0 ? ` · Vuelto: ${fmt(change)}` : "";
      const quien = customer ? ` a ${customer.name}` : "";
      const ped = pedido ? ` · Pedido web #${pedido.id} completado` : "";
      setMsg({ ok: true, text: `Venta #${sale.id}${quien} registrada por ${fmt(sale.total)}${vuelto}${ped}`, saleId: sale.id });
      if (autoTicket) printTicket(sale.id);
      if (sendWa) setShareId(sale.id);   // se abre la ventana para mandar el ticket por WhatsApp
      reset();
      onSold();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
      searchRef.current?.focus();
    }
  };

  // Atajos para cobrar: F2 o Ctrl+Enter
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (document.querySelector(".mo")) return; // hay una ventana abierta
      if (e.key === "F2" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); askCharge(false); }
      if (e.key === "F10") { e.preventDefault(); setQuickOpen(true); }
      // Teclas + y −: suben o bajan la cantidad del último producto agregado.
      // Sirven las del teclado numérico y también las + y − comunes (las notebooks sin teclado numérico
      // las mandan con otro código; por eso antes no andaban en algunas compus).
      // Si se está escribiendo en otro campo (descuento, cantidad…), no hace nada.
      const numpad = e.code === "NumpadAdd" || e.code === "NumpadSubtract";
      const plus = e.code === "NumpadAdd" || e.key === "+" || e.key === "Add";
      const minus = e.code === "NumpadSubtract" || e.key === "-" || e.key === "Subtract";
      if ((plus || minus) && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const t = e.target as HTMLElement | null;
        if (t && t !== searchRef.current && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
        // En el buscador, las + y − comunes son atajo si está vacío o si se acaba de agregar un producto
        // (la lista de resultados está cerrada); si se está escribiendo una búsqueda, se escriben normal.
        if (!numpad && t === searchRef.current && (searchRef.current?.value || "").trim() && showRes) return;
        if (!cart.length) return;
        e.preventDefault();
        const line = cart.find((l) => l.product.id === lastAdded) ?? cart[cart.length - 1];
        const next = line.quantity + (plus ? 1 : -1);
        if (plus && next > line.product.stock_quantity) {
          setMsg({ ok: false, text: `No hay más stock de ${line.product.name} (quedan ${line.product.stock_quantity})` });
          return;
        }
        setQty(line.product.id, next);
        setLastAdded(line.product.id);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  // Busca ya mismo (sin esperar) y agrega si hay una coincidencia exacta o un solo resultado
  const quickAdd = async (term: string) => {
    const my = ++reqId.current;
    setSearching(true); setSearchErr(false);
    try {
      const data: Product[] = await searchProducts(term);
      if (my !== reqId.current) return;
      const exact = data.find((p) => p.sku?.toLowerCase() === term.toLowerCase() || String(p.id) === term);
      const pick = exact || (data.length === 1 ? data[0] : null);
      setResults(data); setHi(0);
      if (pick) add(pick);
      else if (!data.length) setMsg({ ok: false, text: `No encontramos "${term}"` });
    } catch { if (my === reqId.current) { setResults([]); setSearchErr(true); } }
    finally { if (my === reqId.current) setSearching(false); }
  };

  const onSearchKey = (e: React.KeyboardEvent) => {
    // Lista oculta después de agregar: Enter / ↑ / ↓ la vuelven a abrir con los mismos resultados
    if (!showRes && q.trim() && (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") && !e.ctrlKey && !e.metaKey) {
      e.preventDefault(); setShowRes(true); return;
    }
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const term = q.trim();
      if (!term) return;
      // Lector de código de barras: escribe el código y Enter al instante, antes de que lleguen los resultados
      const exact = results.find((p) => p.sku?.toLowerCase() === term.toLowerCase() || String(p.id) === term);
      if (exact) { add(exact); return; }
      if (results[hi] && !searching) { add(results[hi]); return; }
      quickAdd(term);
    }
    else if (e.key === "Escape") { setQ(""); setResults([]); setShowRes(true); }
  };

  return (
    <div className="pos-grid">
      {/* ── IZQUIERDA: buscador + carrito ── */}
      <div className="pos-left">
        <div style={card} className="pos-top">
          <div className="pos-search">
          <input ref={searchRef} value={q} onChange={(e) => { setQ(e.target.value); setShowRes(true); }} onKeyDown={onSearchKey} onClick={() => setShowRes(true)} autoFocus
            placeholder="Buscar o escanear producto…  (↑↓ elegir · Enter agregar · F2 cobrar)"
            style={{ ...inp, fontSize: 15, padding: "13px 14px" }} />
          {q.trim() && showRes && (
            <div className="results">
              {searching && results.length === 0 && <div style={{ padding: 12, fontSize: 13, color: "#999" }}>Buscando…</div>}
              {!searching && searchErr && (
                <div style={{ padding: "10px 12px", fontSize: 13, color: "#b91c1c", display: "flex", alignItems: "center", gap: 10 }}>
                  No se pudo buscar (falló la conexión).
                  <button type="button" onMouseDown={(e) => { e.preventDefault(); setRetryN((n) => n + 1); }}
                    style={{ border: "1px solid #fecaca", background: "#fff", color: "#b91c1c", borderRadius: 7, padding: "4px 10px", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>Reintentar</button>
                </div>
              )}
              {!searching && !searchErr && results.length === 0 && <div style={{ padding: 12, fontSize: 13.5, color: "#667085" }}>No encontramos este producto: <b>«{q.trim()}»</b></div>}
              {results.map((p, i) => {
                const left = p.stock_quantity - inCart(p.id);
                return (
                  <div key={p.id} className={`res-row${i === hi ? " on" : ""}${left > 0 ? "" : " off"}`}
                    onMouseDown={(e) => { e.preventDefault(); add(p); }} onMouseEnter={() => setHi(i)}>
                    <div className="res-img">
                      {p.image_url && <img src={p.image_url} alt="" />}
                    </div>
                    <div className="res-txt">
                      <p className="res-name">{p.name}</p>
                      <p className="res-meta">#{p.id}{p.sku ? ` · ${p.sku}` : ""} · {p.category_name}</p>
                    </div>
                    <span className="res-stock" style={{ color: left <= 0 ? "#ef4444" : left <= config.stock_low_max ? "#d97706" : "#059669" }}>
                      {left <= 0 ? "Sin stock" : `${left} en stock`}
                    </span>
                    <span className="res-price">{fmt(unitPrice(p))}</span>
                  </div>
                );
              })}
            </div>
          )}
          </div>

          {/* Total de la venta: debajo del buscador en celular, al lado en computadora */}
          <div className="sale-total">
            <div className="st-info">
              <span><b>{cart.reduce((s, l) => s + l.quantity, 0)}</b> {cart.reduce((s, l) => s + l.quantity, 0) === 1 ? "artículo" : "artículos"}</span>
              <span>Subtotal <b>{fmt(subtotal)}</b></span>
              {discount > 0 && <span style={{ color: "#d97706" }}>Descuento{discMode === "%" && discRaw > 0 ? ` ${String(discRaw).replace(".", ",")}%` : ""} <b>− {fmt(discount)}</b></span>}
              <span style={{ color: priceList === "wholesale" ? "#7c3aed" : "#0369a1", fontWeight: 700 }}>Precios {priceList === "wholesale" ? "mayoristas" : "minoristas"}</span>
            </div>
            <div className="st-total">
              <span>TOTAL</span>
              <strong>{fmt(total)}</strong>
            </div>
          </div>
        </div>

        {recovered > 0 && cart.length > 0 && !pedido && (
          <div className="ped-banner" style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <span>↺ Se recuperó la venta que tenías cargada ({recovered} {recovered === 1 ? "producto" : "productos"}).</span>
            <button type="button" onClick={() => setRecovered(0)} style={{ border: 0, background: "transparent", cursor: "pointer", fontWeight: 700, fontSize: 16, lineHeight: 1 }} aria-label="Cerrar aviso">×</button>
          </div>
        )}
        {pedidoErr && <div className="ped-banner err">No se pudo armar la venta del pedido: {pedidoErr}</div>}
        {pedido && (
          <div className="ped-banner">
            <div>
              <b>🛒 Venta del pedido web #{pedido.id}</b> · {pedido.customer_name} · el pedido era de {fmt(pedido.total)}
              <div className="ped-sub">Revisá los productos y cobrá: el pedido queda <b>Completado y pagado</b>. El stock se descuenta recién con esta venta.</div>
              {pedido.missing.length > 0 && <div className="ped-warn">No están más en el sistema (no se cargaron): {pedido.missing.join(", ")}</div>}
              {pedido.changed.length > 0 && <div className="ped-warn">Cambió el precio desde el pedido (se cobra el de hoy): {pedido.changed.join(", ")}</div>}
            </div>
            <button onClick={quitarPedido} className="ped-x">Quitar pedido</button>
          </div>
        )}

        <div style={{ ...card, padding: 0 }} className="pos-cart">
          <div className="cart-head">
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>
              Venta actual {cart.length > 0 && <span style={{ color: "#999", fontWeight: 500 }}>· {cart.length} {cart.length === 1 ? "producto" : "productos"} · {cart.reduce((s, l) => s + l.quantity, 0)} u.</span>}
            </h3>
            <div style={{ display: "flex", gap: 6 }}>
              <button onClick={() => setQuickOpen(true)} title="Vender algo que no está cargado (F10)"
                style={{ ...btn("gray"), padding: "6px 12px", background: "#e8f1fb", borderColor: "#bcd2ea", color: "#0f4c8a", fontWeight: 700 }}>+ Artículo rápido <span style={{ fontSize: 11, opacity: .7 }}>F10</span></button>
              {cart.length > 0 && <button onClick={reset} style={{ ...btn("gray"), padding: "6px 12px" }}>Vaciar</button>}
            </div>
          </div>
          {cart.length === 0 ? (
            <p style={{ fontSize: 13, color: "#999", padding: "28px 0", textAlign: "center" }}>Buscá un producto para empezar la venta.</p>
          ) : (
            <div className="cart-table" ref={cartRef}>
              <div className="cart-row cart-th">
                <span>Producto</span><span className="c">Cant.</span><span className="r">P. unit.</span><span className="r">Total</span><span />
              </div>
              {cart.map((l, i) => (
                <div key={l.product.id} data-pid={l.product.id} className={`cart-row ${lastAdded === l.product.id ? "flash" : ""}`}>
                  <span className="cart-name" title={l.product.name}>
                    <b>{i + 1}.</b> {l.product.name}
                    {l.product.quick ? <small style={{ color: "#1c5799", fontWeight: 700 }}>artículo rápido</small> : <small>stock {l.product.stock_quantity}</small>}
                  </span>
                  <span className="cart-qty">
                    <button onClick={() => setQty(l.product.id, l.quantity - 1)} disabled={l.quantity <= 1} aria-label="Menos">−</button>
                    <QtyInput value={l.quantity} max={l.product.stock_quantity} onChange={(n) => setQty(l.product.id, n)}
                              onDone={() => searchRef.current?.focus()} />
                    <button onClick={() => setQty(l.product.id, l.quantity + 1)} disabled={l.quantity >= l.product.stock_quantity} aria-label="Más">+</button>
                  </span>
                  {l.product.quick ? (
                    <span className="r cart-unit">{fmt(linePrice(l))}</span>
                  ) : (
                    <span className="cart-price">
                      <button type="button" className={`cart-list ${lineList(l) === "wholesale" ? "may" : "min"}`}
                        onClick={() => setLineList(l.product.id, lineList(l) === "wholesale" ? "retail" : "wholesale")}
                        title={`Precio ${lineList(l) === "wholesale" ? "mayorista" : "minorista"}: tocá para cambiar a ${lineList(l) === "wholesale" ? "minorista" : "mayorista"}`}>
                        {lineList(l) === "wholesale" ? "May" : "Min"}
                      </button>
                      <PriceInput value={linePrice(l)} edited={l.price !== undefined} onCommit={(n) => setLinePrice(l.product.id, n)}
                                  onDone={() => searchRef.current?.focus()} />
                    </span>
                  )}
                  <span className="r cart-sub">{fmt(linePrice(l) * l.quantity)}</span>
                  <button className="cart-x" onClick={() => remove(l.product.id)} title="Quitar" aria-label="Quitar">✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── DERECHA: cobro ── */}
      <div style={card} className="pos-pay">
        <label style={label}>CLIENTE <span style={{ fontWeight: 500, color: "#9ca3af" }}>(opcional)</span></label>
        <div style={{ marginBottom: 14 }}>
          <CustomerPicker value={customer} onChange={pickCustomer} />
        </div>

        <label style={label}>LISTA DE PRECIOS</label>
        <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          <button onClick={() => changePriceList("wholesale")} style={seg(priceList === "wholesale")}>Mayorista</button>
          <button onClick={() => changePriceList("retail")} style={seg(priceList === "retail")}>Minorista</button>
        </div>

        <label style={label}>DESCUENTO</label>
        <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          <input value={discInput} onChange={(e) => setDiscInput(e.target.value)} inputMode="decimal" placeholder="0" style={{ ...inp, flex: 1 }} />
          <button onClick={() => setDiscMode("$")} style={{ ...seg(discMode === "$"), flex: "0 0 44px" }}>$</button>
          <button onClick={() => setDiscMode("%")} style={{ ...seg(discMode === "%"), flex: "0 0 44px" }}>%</button>
        </div>

        <label style={label}>FORMA DE PAGO</label>
        <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          <button onClick={() => setPayMode("cash")} style={seg(payMode === "cash")}>Efectivo</button>
          <button onClick={() => setPayMode("transfer")} style={seg(payMode === "transfer")}>Transferencia</button>
          <button onClick={() => setPayMode("mixed")} style={seg(payMode === "mixed")}>Mixto</button>
        </div>

        {payMode === "mixed" && (
          <div style={{ marginBottom: 10 }}>
            <label style={label}>MONTO POR TRANSFERENCIA</label>
            <input value={transferPart} onChange={(e) => setTransferPart(e.target.value)} inputMode="decimal" placeholder="0" style={inp} />
            <p style={{ fontSize: 12, color: "#666", marginTop: 5 }}>Resto en efectivo: <b>{fmt(cashAmt)}</b></p>
          </div>
        )}

        {cashAmt > 0 && (
          <div style={{ marginBottom: 12 }}>
            <label style={label}>EFECTIVO RECIBIDO <span style={{ fontWeight: 400, color: "#999" }}>(opcional, para el vuelto)</span></label>
            <input value={received} onChange={(e) => setReceived(e.target.value)} inputMode="decimal" placeholder={String(cashAmt)} style={inp} />
            {change !== null && (
              <p style={{ fontSize: 14, fontWeight: 700, marginTop: 6, color: change < 0 ? "#ef4444" : "#059669" }}>
                {change < 0 ? `Faltan ${fmt(-change)}` : `Vuelto: ${fmt(change)}`}
              </p>
            )}
          </div>
        )}

        {/* Un solo botón para cobrar: cobra e imprime el ticket (F2) */}
        <button onClick={() => askCharge(false)} disabled={!canCharge}
          style={{ ...btn("primary"), width: "100%", padding: "13px 14px", fontSize: 17, fontWeight: 800, opacity: canCharge ? 1 : .5,
                   background: "#16a34a", borderColor: "#16a34a", display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <span>{busy ? "Registrando…" : `Cobrar ${fmt(total)}`}</span>
          {!busy && <span style={{ fontSize: 12, fontWeight: 600, opacity: .9 }}>e imprimir el ticket</span>}
        </button>

        {/* Si el cliente quiere el ticket por WhatsApp: cobra, imprime y abre la ventana para mandarlo */}
        <button onClick={() => askCharge(true)} disabled={!canCharge} className="pos-cobrar-wa"
          style={{ opacity: canCharge ? 1 : .5, cursor: canCharge ? "pointer" : "default" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3z"/></svg>
          Cobrar y mandar ticket por WhatsApp
        </button>

        {/* Módulos opcionales (por ejemplo, venta a cuenta corriente) */}
        <Slot name="pos.cobro"
          cart={cart.map((l) => ({ product_id: l.product.id, name: l.product.name, quantity: l.quantity, unit_price: linePrice(l), price_list: lineList(l), ...(l.price !== undefined ? { price: l.price } : {}) }))}
          customer={customer} priceList={priceList} discount={discount} subtotal={subtotal} total={total}
          ready={cart.length > 0 && !busy}
          onDone={(sale: { id: number; total: number }, text?: string) => {
            setMsg({ ok: true, text: text || `Venta #${sale.id} registrada por ${fmt(sale.total)}`, saleId: sale.id });
            if (autoTicket) printTicket(sale.id);
            reset(); onSold(); searchRef.current?.focus();
          }} />

        {msg && (
          <div style={{ marginTop: 12, padding: "10px 12px", borderRadius: 8, fontSize: 13, fontWeight: 600,
                        background: msg.ok ? "rgba(16,185,129,.1)" : "rgba(239,68,68,.1)", color: msg.ok ? "#059669" : "#ef4444",
                        border: `1px solid ${msg.ok ? "rgba(16,185,129,.3)" : "rgba(239,68,68,.3)"}` }}>
            {msg.text}
            {msg.saleId && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                <button onClick={() => printTicket(msg.saleId!)} style={{ ...btn("gray"), padding: "5px 10px", fontSize: 12 }}>
                  🖨 Imprimir de nuevo
                </button>
                {sentIds.has(msg.saleId!) ? (
                  <button disabled title="El ticket ya se mandó por WhatsApp" style={{ ...btn("gray"), padding: "5px 10px", fontSize: 12, color: "#15803d", cursor: "default" }}>
                    ✓ Enviado por WhatsApp
                  </button>
                ) : (
                  <button onClick={() => setShareId(msg.saleId!)} style={{ ...btn("green"), padding: "5px 10px", fontSize: 12 }}>
                    📱 Enviar por WhatsApp
                  </button>
                )}
              </div>
            )}
        {shareId && <ShareTicket saleId={shareId} afterSale onSent={(id) => setSentIds((x) => new Set(x).add(id))}
                                 onClose={() => { setShareId(null); setTimeout(() => searchRef.current?.focus(), 50); }} />}
          </div>
        )}
        {quickOpen && <QuickItem onAdd={addQuick} onClose={() => { setQuickOpen(false); setTimeout(() => searchRef.current?.focus(), 0); }} />}
        {confirmWa !== null && (
          <ConfirmCharge
            sendWa={confirmWa} total={total} subtotal={subtotal} discount={discount}
            discLabel={discMode === "%" && discRaw > 0 ? `Descuento ${String(discRaw).replace(".", ",")}%` : "Descuento"}
            lines={cart.length} units={cart.reduce((a, l) => a + l.quantity, 0)}
            customer={customer?.name || "Consumidor final"}
            priceList={(() => { const ls = new Set(cart.filter((l) => !l.product.quick).map(lineList)); const v = ls.size === 1 ? [...ls][0] : null; return v ? (v === "wholesale" ? "Mayorista" : "Minorista") : ls.size > 1 ? "Mixta (según cada artículo)" : priceList === "wholesale" ? "Mayorista" : "Minorista"; })()}
            cash={cashAmt} transfer={transferAmt} change={change} print={autoTicket}
            onConfirm={() => charge(confirmWa)}
            onCancel={() => { setConfirmWa(null); setTimeout(() => searchRef.current?.focus(), 50); }} />
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// VENTAS DEL TURNO
// ═══════════════════════════════════════════════════════════════════
// ─── Últimas 5 ventas (columna de la izquierda en Ventas, en la compu) ───
export function UltimasVentas({ refreshKey, onVerTodas }: { refreshKey: number; onVerTodas: () => void }) {
  const [list, setList] = useState<Sale[] | null>(null);
  const [shareId, setShareId] = useState<number | null>(null);
  const load = useCallback(() => { api("/api/pos/sales").then((d: Sale[]) => setList(d.slice(0, 5))).catch(() => {}); }, []);
  useEffect(load, [load, refreshKey]);
  if (!list) return null;
  return (
    <div className="ult">
      <div className="ult-h"><b>Últimas ventas</b><button onClick={onVerTodas}>Ver todas →</button></div>
      {list.length === 0 && <p className="ult-empty">Todavía no hay ventas en esta caja.</p>}
      {list.map((x) => {
        const sent = !!x.wa_sent_at;
        return (
          <div key={x.id} className={`ult-r${x.status === "voided" ? " v" : ""}`}>
            <div className="ult-t">
              <span>#{x.id} · {new Date(x.created_at).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false })}</span>
              <b>{fmt(x.total)}</b>
            </div>
            <div className="ult-b">
              <span className="ult-c">{x.status === "voided" ? "Anulada" : x.customer_name || "Consumidor final"}</span>
              <span className="ult-a">
                <button title="Imprimir" aria-label="Imprimir" onClick={() => printTicket(x.id)}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>
                </button>
                {x.status !== "voided" && (sent
                  ? <span className="ult-ok" title="Ticket ya enviado por WhatsApp">✓ Enviado</span>
                  : <button className="wa" title="Enviar ticket por WhatsApp" onClick={() => setShareId(x.id)}>WhatsApp</button>)}
              </span>
            </div>
          </div>
        );
      })}
      {shareId && <ShareTicket saleId={shareId} onSent={() => {}} onClose={() => { setShareId(null); load(); }} />}
    </div>
  );
}

type Resumen = { count: number; voided: number; total: number; cash: number; transfer: number; units: number };
const PRESETS: [string, string, number][] = [["hoy", "Hoy", 0], ["7", "7 días", 6], ["30", "30 días", 29], ["anio", "Este año", -1]];
const rangoDe = (k: string): [string, string] => {
  const hoy = dayKey(new Date());
  const p = PRESETS.find((x) => x[0] === k);
  if (!p) return [hoy, hoy];
  if (p[2] === -1) return [`${hoy.slice(0, 4)}-01-01`, hoy];
  return [dayKey(new Date(Date.now() - p[2] * 864e5)), hoy];
};

/** Lista de ventas.
 *  • Normal (Caja / Ventas de hoy): las ventas de la caja abierta.
 *  • todas (Contabilidad): TODAS las ventas, por fechas, de a 30, y el dueño puede anular, sacar productos
 *    y cambiar la forma de pago o el cliente, aunque la caja de ese día ya esté cerrada. */
export function SalesList({ refreshKey, onChange, canVoid, todas = false }: { refreshKey: number; onChange: () => void; canVoid: boolean; todas?: boolean }) {
  const [sales, setSales] = useState<Sale[]>([]);
  const [[desde, hasta], setRango] = useState<[string, string]>(() => rangoDe("30"));
  const [preset, setPreset] = useState("30");
  const [hasMore, setHasMore] = useState(false);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadErr, setLoadErr] = useState("");
  const reqN = useRef(0);
  // Modificar forma de pago / cliente
  const [editing, setEditing] = useState<Sale | null>(null);
  const [edPays, setEdPays] = useState<{ method: "cash" | "transfer"; amount: string }[]>([]);
  const [edCli, setEdCli] = useState<PickedCustomer | null>(null);
  const [loading, setLoading] = useState(true);
  const [voiding, setVoiding] = useState<Sale | null>(null);
  const [voidQty, setVoidQty] = useState<Record<number, string>>({});   // unidades a devolver por producto (id del renglón)
  const [shareId, setShareId] = useState<number | null>(null);
  const [sentIds, setSentIds] = useState<Set<number>>(new Set());   // tickets ya mandados por WhatsApp
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "cash" | "transfer" | "voided">("all");
  const [open, setOpen] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Anular un producto de una venta ya hecha
  const [itemVoid, setItemVoid] = useState<{ sale: Sale; item: Sale["items"][number] } | null>(null);
  const [itemQty, setItemQty] = useState("1");

  const urlTodas = (offset: number) => {
    const p = new URLSearchParams({ todas: "1", desde, hasta, offset: String(offset), estado: filter });
    if (q.trim()) p.set("q", q.trim());
    return `/api/pos/sales?${p}`;
  };
  const load = useCallback(() => {
    if (!todas) {
      api("/api/pos/sales").then(setSales).catch(() => {}).finally(() => setLoading(false));
      return;
    }
    const my = ++reqN.current;
    setLoading(true); setLoadErr("");
    api(urlTodas(0))
      .then((d) => { if (my !== reqN.current) return; setSales(d.rows); setHasMore(d.has_more); setResumen(d.resumen); })
      .catch((e) => { if (my === reqN.current) setLoadErr(e.message); })
      .finally(() => { if (my === reqN.current) setLoading(false); });
  }, [todas, desde, hasta, filter, q]); // eslint-disable-line react-hooks/exhaustive-deps
  // En "todas" la búsqueda va a la base: se espera un poquito mientras se escribe
  useEffect(() => {
    const t = setTimeout(load, todas && q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const d = await api(urlTodas(sales.length));
      setSales((prev) => { const seen = new Set(prev.map((x) => x.id)); return [...prev, ...d.rows.filter((x: Sale) => !seen.has(x.id))]; });
      setHasMore(d.has_more);
    } catch (e: any) { setLoadErr(e.message); } finally { setLoadingMore(false); }
  };
  const extra = todas ? { desde_contabilidad: true } : {};

  const openEdit = (x: Sale) => {
    setEditing(x); setErr("");
    setEdPays(x.payments.length ? x.payments.map((p) => ({ method: p.method, amount: String(p.amount) })) : [{ method: "cash", amount: String(x.total) }]);
    setEdCli(x.customer_id ? { id: x.customer_id, name: x.customer_name || "", phone: null, customer_type: "retail" } : null);
  };
  const doEdit = async () => {
    if (!editing) return;
    setBusy(true); setErr("");
    try {
      await api(`/api/pos/sales/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          payments: edPays.map((p) => ({ method: p.method, amount: parseNum(p.amount) })).filter((p) => p.amount > 0),
          customer_id: edCli?.id ?? null,
        }),
      });
      setEditing(null); load(); onChange();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  // Abrir "Anular venta": por defecto se devuelven todas las unidades; se puede bajar la cantidad de cada producto
  const openVoid = (x: Sale) => {
    setVoiding(x); setReason(""); setErr("");
    setVoidQty(Object.fromEntries(x.items.filter((i) => i.id).map((i) => [i.id as number, String(i.quantity)])));
  };
  const doVoid = async () => {
    if (!voiding) return;
    setBusy(true); setErr("");
    try {
      const eligible = voiding.items.length > 0 && voiding.items.every((i) => i.id);
      const sel = eligible ? voiding.items.map((i) => ({ id: i.id as number, quantity: Number(voidQty[i.id as number] || 0), max: i.quantity })) : [];
      const todo = !eligible || sel.every((x) => x.quantity === x.max);
      await api(`/api/pos/sales/${voiding.id}/void`, {
        method: "POST",
        body: JSON.stringify({ reason, ...(todo ? {} : { items: sel.filter((x) => x.quantity > 0).map(({ id, quantity }) => ({ id, quantity })) }), ...extra }),
      });
      setVoiding(null); setReason(""); load(); onChange();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const openItemVoid = (sale: Sale, item: Sale["items"][number]) => {
    setItemVoid({ sale, item }); setItemQty(item.quantity === 1 ? "1" : ""); setReason(""); setErr("");
  };
  const doItemVoid = async () => {
    if (!itemVoid?.item.id) return;
    setBusy(true); setErr("");
    try {
      await api(`/api/pos/sales/${itemVoid.sale.id}/items/${itemVoid.item.id}/void`, {
        method: "POST", body: JSON.stringify({ quantity: Number(itemQty), reason, ...extra }),
      });
      setItemVoid(null); setReason(""); load(); onChange();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };
  // Lo que se le devuelve al cliente (el descuento de la venta se reparte en la misma proporción)
  const itemRefund = (sale: Sale, unitPrice: number, q: number) => {
    const sub = unitPrice * q;
    return Math.round((sale.subtotal > 0 ? sub - sale.discount * sub / sale.subtotal : sub) * 100) / 100;
  };

  const payLabel = (s: Sale) => s.payments.map((p) => `${metodoLabel(p.method, true)} ${fmt(p.amount)}`).join(" + ") || "—";

  // Resumen del turno (solo ventas vigentes)
  const ok = sales.filter((x) => x.status === "completed");
  const sum = todas && resumen ? resumen : {
    count: ok.length,
    total: ok.reduce((a, x) => a + x.total, 0),
    cash: ok.reduce((a, x) => a + x.payments.filter((p) => p.method === "cash").reduce((b, p) => b + p.amount, 0), 0),
    transfer: ok.reduce((a, x) => a + x.payments.filter((p) => p.method === "transfer").reduce((b, p) => b + p.amount, 0), 0),
    units: ok.reduce((a, x) => a + x.items.reduce((b, i) => b + i.quantity, 0), 0),
    voided: sales.length - ok.length,
  };
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = todas ? sales : sales.filter((x) =>
    (filter === "all" || (filter === "voided" ? x.status === "voided"
      : x.status === "completed" && x.payments.some((p) => p.method === filter))) &&
    words.every((w) => `#${x.id} ${x.id} ${x.customer_name || "consumidor final"} ${x.seller_name || ""} ${x.items.map((i) => i.name).join(" ")}`.toLowerCase().includes(w)));

  return (
    <div style={card}>
      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>{todas ? "Todas las ventas" : "Ventas de esta caja"}</h3>

      {todas && (
        <div className="sl-range">
          {PRESETS.map(([k, l]) => (
            <button key={k} onClick={() => { setPreset(k); setRango(rangoDe(k)); }} style={{ ...seg(preset === k), flex: "0 0 auto", padding: "7px 12px", fontSize: 12 }}>{l}</button>
          ))}
          <span className="sl-dates">
            <input type="date" value={desde} max={hasta} onChange={(e) => { if (e.target.value) { setPreset(""); setRango([e.target.value, hasta]); } }} style={{ ...inp, padding: "6px 8px", fontSize: 13 }} />
            <span>a</span>
            <input type="date" value={hasta} min={desde} onChange={(e) => { if (e.target.value) { setPreset(""); setRango([desde, e.target.value]); } }} style={{ ...inp, padding: "6px 8px", fontSize: 13 }} />
          </span>
        </div>
      )}
      {todas && loadErr && <p style={{ color: "#ef4444", fontSize: 13, marginBottom: 8 }}>{loadErr}</p>}

      {(todas || (!loading && sales.length > 0)) && (
        <>
          <div className="sl-sum">
            <div><span>Ventas</span><b>{sum.count}</b><small>{sum.units} unidades</small></div>
            <div className="main"><span>Total vendido</span><b>{fmt(sum.total)}</b><small>{sum.count ? `promedio ${fmt(sum.total / sum.count)}` : "—"}</small></div>
            <div><span>Efectivo</span><b>{fmt(sum.cash)}</b></div>
            <div><span>Transferencia</span><b>{fmt(sum.transfer)}</b></div>
            {sum.voided > 0 && <div className="void"><span>Anuladas</span><b>{sum.voided}</b></div>}
          </div>
          <div className="sl-tools">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por N°, cliente o producto…" style={{ ...inp, flex: "1 1 220px" }} />
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {([["all", "Todas"], ["cash", "Efectivo"], ["transfer", "Transferencia"], ...(sum.voided || (todas && filter === "voided") ? [["voided", "Anuladas"]] : [])] as [typeof filter, string][]).map(([k, l]) => (
                <button key={k} onClick={() => setFilter(k)} style={{ ...seg(filter === k), flex: "0 0 auto", padding: "7px 12px", fontSize: 12 }}>{l}</button>
              ))}
            </div>
          </div>
        </>
      )}

      {loading && !(todas && sales.length) ? <p style={{ fontSize: 13, color: "#999" }}>Cargando…</p> : sales.length === 0 ? (
        <p style={{ fontSize: 13, color: "#999" }}>{todas ? (q || filter !== "all" ? "Ninguna venta coincide." : "No hay ventas en esas fechas.") : "Todavía no hay ventas en este turno."}</p>
      ) : (
        <div className="sl-table">
          <div className="sl-row sl-th"><span>N°</span><span>Hora</span><span>Cliente</span><span>Productos</span><span>Pago</span><span className="r">Total</span><span /></div>
          {shown.length === 0 && <p style={{ fontSize: 13, color: "#999", padding: 16, textAlign: "center" }}>Ninguna venta coincide.</p>}
          {shown.map((x) => {
            const units = x.items.reduce((a, i) => a + i.quantity, 0);
            const isOpen = open === x.id;
            return (
              <div key={x.id} className={`sl-item ${x.status === "voided" ? "voided" : ""} ${isOpen ? "open" : ""}`}>
                <div className="sl-row" onClick={() => setOpen(isOpen ? null : x.id)} role="button" tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter") setOpen(isOpen ? null : x.id); }}>
                  <span className="sl-id">#{x.id}</span>
                  <span className="sl-muted" title={new Date(x.created_at).toLocaleString("es-AR")}>{fmtWhen(x.created_at)}</span>
                  <span className="sl-cli">
                    {x.customer_name || <i>Consumidor final</i>}
                    {x.price_list === "wholesale" && <em>May.</em>}
                    {x.status === "voided" && <em className="v">Anulada</em>}
                  </span>
                  <span className="sl-prods">{x.items.length === 1 ? `${x.items[0].quantity > 1 ? `${x.items[0].quantity}× ` : ""}${x.items[0].name}` : `${x.items.length} productos · ${units} u.`}</span>
                  <span className="sl-muted">{x.payments.length > 1 ? "Mixto" : metodoLabel(x.payments[0]?.method || "cash")}</span>
                  <span className="r sl-total">{fmt(x.total)}</span>
                  <span className="sl-acts" onClick={(e) => e.stopPropagation()}>
                    {x.wa_sent_at || sentIds.has(x.id) ? (
                      <button disabled className="sl-wa sent"
                              title={`Ticket ya enviado por WhatsApp${x.wa_sent_to ? ` a ${x.wa_sent_to}` : ""}${x.wa_sent_at ? ` · ${new Date(x.wa_sent_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}` : ""}`}>
                        ✓ Enviado
                      </button>
                    ) : (
                      <button onClick={() => setShareId(x.id)} title="Enviar ticket por WhatsApp" className="sl-wa">WhatsApp</button>
                    )}
                    <button onClick={() => printTicket(x.id)} title="Imprimir ticket" aria-label="Imprimir ticket" className="sl-btn sl-print">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>
                    </button>
                    {canVoid && x.status === "completed" && <button onClick={() => openVoid(x)} title="Anular" className="sl-btn red">Anular</button>}
                    <span className="sl-chev">{isOpen ? "▴" : "▾"}</span>
                  </span>
                </div>
                {isOpen && (
                  <div className="sl-detail">
                    {x.items.map((i, k) => (
                      <div key={k} className="sl-line">
                        <span>{i.name}</span>
                        <span className="sl-muted">{i.quantity} × {fmt(i.unit_price)}</span>
                        <b>{fmt(i.subtotal)}</b>
                        {x.status === "completed" && i.id ? (
                          <button className="sl-xitem" onClick={() => openItemVoid(x, i)} title="Sacar este producto de la venta">✕ Anular</button>
                        ) : <span />}
                      </div>
                    ))}
                    {x.discount > 0 && <div className="sl-line"><span>{discountLabel(x.subtotal, x.discount)}</span><span /><b style={{ color: "#d97706" }}>− {fmt(x.discount)}</b></div>}
                    <div className="sl-line" style={{ borderTop: "1px dashed #e5e7eb", paddingTop: 6 }}>
                      <span className="sl-muted">{payLabel(x)}{x.seller_name ? ` · vendió ${x.seller_name}` : ""}{x.void_reason ? ` · Motivo: ${x.void_reason}` : ""}{x.notes ? ` · ${x.notes}` : ""}</span>
                      <span /><b>{fmt(x.total)}</b>
                    </div>
                    <div className="sl-print2">
                      <button onClick={() => printTicket(x.id, "ticket")}>🧾 Imprimir ticket</button>
                      <button onClick={() => printTicket(x.id, "a4")}>📄 Imprimir hoja A4</button>
                      {todas && x.status === "completed" && (
                        <button onClick={() => openEdit(x)}>✎ Editar venta</button>
                      )}
                      {x.status === "completed" && (
                        <button className="red" onClick={() => openVoid(x)}>✕ Anular venta</button>
                      )}
                    </div>
                    {todas && x.status === "completed" && x.session_status && x.session_status !== "open" && (
                      <p className="sl-hint">Es de una caja ya cerrada: si la corregís, cambian las ventas y la ganancia de ese día; el cierre de caja que se hizo ese día queda como estaba.</p>
                    )}
                    {x.status === "completed" && (
                      <p className="sl-hint">Para sacar un solo producto, tocá <b>Anular</b> al lado de ese producto.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {todas && hasMore && (
            <button onClick={loadMore} disabled={loadingMore} className="sl-more">
              {loadingMore ? "Cargando…" : `Ver más ventas (se muestran ${sales.length})`}
            </button>
          )}
        </div>
      )}

      {editing && (() => {
        const suma = Math.round(edPays.reduce((a, p) => a + parseNum(p.amount), 0) * 100) / 100;
        const okSum = Math.abs(suma - editing.total) <= 0.01;
        const setP = (i: number, v: Partial<{ method: "cash" | "transfer"; amount: string }>) =>
          setEdPays((ps) => ps.map((p, k) => (k === i ? { ...p, ...v } : p)));
        return (
          <Modal onClose={() => setEditing(null)}>
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Editar venta #{editing.id}</h3>
            <p style={{ fontSize: 13, color: "#666", marginBottom: 14 }}>{fmtWhen(editing.created_at)} · Total {fmt(editing.total)}</p>

            <label style={label}>PRODUCTOS</label>
            <div className="ed-items">
              {editing.items.map((i, k) => (
                <div key={k} className="ed-item">
                  <span className="q">{i.quantity}×</span>
                  <span className="n">{i.name}</span>
                  <span className="p">{fmt(i.subtotal)}</span>
                  {i.id ? (
                    <button onClick={() => { const s = editing; setEditing(null); openItemVoid(s, i); }} title="Sacar este producto de la venta (vuelve al stock)">
                      {i.quantity > 1 ? "Quitar…" : "Quitar"}
                    </button>
                  ) : <span />}
                </div>
              ))}
            </div>
            <p style={{ fontSize: 12, color: "#888", margin: "6px 0 14px" }}>Al quitar un producto vuelve al stock y se descuenta del total. Si es el único, se anula la venta.</p>

            <label style={label}>FORMA DE PAGO</label>
            <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
              <button onClick={() => setEdPays([{ method: "cash", amount: String(editing.total) }])} style={{ ...btn("gray"), padding: "6px 10px", fontSize: 12 }}>Todo efectivo</button>
              <button onClick={() => setEdPays([{ method: "transfer", amount: String(editing.total) }])} style={{ ...btn("gray"), padding: "6px 10px", fontSize: 12 }}>Todo transferencia</button>
              {edPays.length === 1 && <button onClick={() => setEdPays([{ method: "cash", amount: "" }, { method: "transfer", amount: "" }])} style={{ ...btn("gray"), padding: "6px 10px", fontSize: 12 }}>Mitad y mitad</button>}
            </div>
            {edPays.map((p, i) => (
              <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <select value={p.method} onChange={(e) => setP(i, { method: e.target.value as "cash" | "transfer" })} style={{ ...inp, flex: "0 0 150px" }}>
                  <option value="cash">Efectivo</option><option value="transfer">Transferencia</option>
                </select>
                <input value={p.amount} onChange={(e) => setP(i, { amount: e.target.value })} inputMode="decimal" placeholder="$" style={{ ...inp, flex: 1 }} />
                {edPays.length > 1 && <button onClick={() => setEdPays((ps) => ps.filter((_, k) => k !== i))} style={{ ...btn("gray"), padding: "0 10px" }} aria-label="Quitar">×</button>}
              </div>
            ))}
            <p style={{ fontSize: 12.5, marginBottom: 14, color: okSum ? "#059669" : "#b45309" }}>
              {okSum ? "✓ Los pagos suman el total" : `Los pagos suman ${fmt(suma)}: tienen que sumar ${fmt(editing.total)}`}
            </p>

            <label style={label}>CLIENTE</label>
            <CustomerPicker value={edCli} onChange={setEdCli} />

            {err && <p style={{ color: "#ef4444", fontSize: 12, marginTop: 8 }}>{err}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <button onClick={() => setEditing(null)} style={{ ...btn("gray"), flex: 1 }}>Cancelar</button>
              <button onClick={doEdit} disabled={busy || !okSum} style={{ ...btn("primary"), flex: 1, opacity: busy || !okSum ? .5 : 1 }}>
                {busy ? "Guardando…" : "Guardar cambios"}
              </button>
            </div>
          </Modal>
        );
      })()}

      {shareId && <ShareTicket saleId={shareId} onSent={(id) => setSentIds((x) => new Set(x).add(id))}
                               onClose={() => { setShareId(null); load(); }} />}
      {voiding && (() => {
        const eligible = voiding.items.length > 0 && voiding.items.every((i) => i.id);
        const rows = voiding.items.map((i) => {
          const q = eligible ? Number(voidQty[i.id as number] ?? "") : i.quantity;
          return { i, q, ok: Number.isInteger(q) && q >= 0 && q <= 100000, extra: Math.max(0, q - i.quantity) };
        });
        const anyBad = rows.some((r) => !r.ok);
        const units = rows.reduce((t, r) => t + (r.ok ? r.q : 0), 0);
        const extras = rows.reduce((t, r) => t + (r.ok ? r.extra : 0), 0);   // unidades de más: solo suman al stock
        const allFull = !eligible || rows.every((r) => r.q >= r.i.quantity);
        const refund = Math.round(rows.reduce((t, r) => t + (r.ok ? itemRefund(voiding, r.i.unit_price, Math.min(r.q, r.i.quantity)) : 0), 0) * 100) / 100;
        const canGo = !busy && !!reason.trim() && !anyBad && units > 0;
        return (
          <Modal onClose={() => setVoiding(null)}>
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>Anular venta #{voiding.id}</h3>
            {eligible ? (
              <>
                <p style={{ fontSize: 13, color: "#666", marginBottom: 10 }}>
                  Elegí cuántas unidades de cada producto se devuelven. Si no tocás nada, se anula toda la venta.
                  Podés poner más unidades de las vendidas (por ejemplo de un stock viejo): las de más solo suman al stock.
                </p>
                <div style={{ marginBottom: 12, maxHeight: "38vh", overflowY: "auto" }}>
                  {rows.map(({ i, q, ok, extra }) => (
                    <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: "1px solid #f1f1f1" }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.name}</div>
                        <div style={{ fontSize: 11, color: "#888" }}>En la venta: {i.quantity} × {fmt(i.unit_price)}</div>
                        {ok && extra > 0 && <div style={{ fontSize: 11, color: "#b45309", fontWeight: 600 }}>+{extra} de más: solo suman al stock</div>}
                      </div>
                      <input value={voidQty[i.id as number] ?? ""} inputMode="numeric" aria-label={`Unidades a devolver de ${i.name}`}
                        onChange={(e) => setVoidQty((m) => ({ ...m, [i.id as number]: e.target.value.replace(/\D/g, "") }))}
                        onFocus={(e) => e.target.select()}
                        style={{ ...inp, width: 58, textAlign: "center", padding: "8px 4px", borderColor: ok ? undefined : "#ef4444" }} />
                      <span style={{ fontSize: 11, color: "#888", whiteSpace: "nowrap" }}>de {i.quantity}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p style={{ fontSize: 13, color: "#666", marginBottom: 14 }}>
                Se devuelve el stock de {voiding.items.reduce((t, i) => t + i.quantity, 0)} unidades y {fmt(voiding.total)} deja de contar en la caja.
              </p>
            )}
            <label style={label}>MOTIVO</label>
            <input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus placeholder="Ej: el cliente lo devolvió / error de carga" style={inp} />
            {eligible && units > 0 && !anyBad && (
              <p style={{ fontSize: 13, marginTop: 12, padding: "10px 12px", borderRadius: 10, background: "#fef2f2", color: "#991b1b" }}>
                {allFull
                  ? <>Se anula <b>la venta entera</b>: vuelven {units} {units === 1 ? "unidad" : "unidades"} al stock y {fmt(voiding.total)} deja de contar en la caja.{extras > 0 && <> De esas, <b>{extras}</b> son de más y no devuelven plata.</>}</>
                  : <>Vuelven <b>{units}</b> {units === 1 ? "unidad" : "unidades"} al stock y se devuelven <b>{fmt(refund)}</b>. La venta queda en <b>{fmt(Math.max(0, voiding.total - refund))}</b>.{extras > 0 && <> De esas, <b>{extras}</b> son de más y no devuelven plata.</>}</>}
              </p>
            )}
            {anyBad && <p style={{ color: "#ef4444", fontSize: 12, marginTop: 8 }}>Revisá las cantidades: tienen que ser números enteros.</p>}
            {err && <p style={{ color: "#ef4444", fontSize: 12, marginTop: 8 }}>{err}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <button onClick={() => setVoiding(null)} style={{ ...btn("gray"), flex: 1 }}>Cancelar</button>
              <button onClick={doVoid} disabled={!canGo} style={{ ...btn("red"), flex: 1, opacity: canGo ? 1 : .5 }}>
                {busy ? "Anulando…" : allFull ? "Anular venta" : `Devolver ${units} ${units === 1 ? "unidad" : "unidades"}`}
              </button>
            </div>
          </Modal>
        );
      })()}
      {itemVoid && (() => {
        const { sale, item } = itemVoid;
        const q = Number(itemQty);
        const qOk = Number.isInteger(q) && q >= 1 && q <= 100000;
        const qSale = Math.min(q, item.quantity), extraQ = Math.max(0, q - item.quantity);   // las de más solo suman al stock
        const all = sale.items.length === 1 && q >= item.quantity;
        return (
          <Modal onClose={() => setItemVoid(null)}>
            <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>Anular producto de la venta #{sale.id}</h3>
            <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{item.name}</p>
            <p style={{ fontSize: 13, color: "#666", marginBottom: 14 }}>En la venta: {item.quantity} × {fmt(item.unit_price)}</p>
            <label style={label}>¿CUÁNTAS UNIDADES SE DEVUELVEN?</label>
            <div style={{ display: "flex", gap: 6, marginBottom: 4 }}>
              <input value={itemQty} onChange={(e) => setItemQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" autoFocus
                onFocus={(e) => e.target.select()} placeholder="Cantidad" style={{ ...inp, flex: 1 }} />
              {item.quantity > 1 && <button onClick={() => setItemQty(String(item.quantity))} style={{ ...btn("gray"), whiteSpace: "nowrap" }}>Todas ({item.quantity})</button>}
            </div>
            <p style={{ fontSize: 11, color: "#888", marginBottom: 12 }}>Podés poner más que las vendidas (stock viejo): las de más solo suman al stock.</p>
            <label style={label}>MOTIVO</label>
            <input value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && qOk && reason.trim() && !busy) doItemVoid(); }}
              placeholder="Ej: lo devolvió / se cargó de más" style={inp} />
            {qOk && (
              <p style={{ fontSize: 13, marginTop: 12, padding: "10px 12px", borderRadius: 10, background: "#fef2f2", color: "#991b1b" }}>
                {all
                  ? <>Es el único producto de la venta: <b>se anula la venta entera</b> ({fmt(sale.total)}).</>
                  : <>Vuelven <b>{q}</b> {q === 1 ? "unidad" : "unidades"} al stock y se devuelven <b>{fmt(itemRefund(sale, item.unit_price, qSale))}</b>.
                      La venta queda en <b>{fmt(Math.max(0, sale.total - itemRefund(sale, item.unit_price, qSale)))}</b>.</>}
                {extraQ > 0 && <> {all ? "Vuelven" : "De esas,"} <b>{extraQ}</b> {all ? "unidades de más al stock" : "son de más"} y no devuelven plata.</>}
              </p>
            )}
            {err && <p style={{ color: "#ef4444", fontSize: 12, marginTop: 8 }}>{err}</p>}
            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <button onClick={() => setItemVoid(null)} style={{ ...btn("gray"), flex: 1 }}>Cancelar</button>
              <button onClick={doItemVoid} disabled={busy || !qOk || !reason.trim()}
                style={{ ...btn("red"), flex: 1, opacity: busy || !qOk || !reason.trim() ? .5 : 1 }}>
                {busy ? "Anulando…" : "Anular producto"}
              </button>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// INGRESOS / RETIROS MANUALES
// ═══════════════════════════════════════════════════════════════════
export function Movements({ refreshKey, onChange }: { refreshKey: number; onChange: () => void }) {
  const [list, setList] = useState<Movement[]>([]);
  const [type, setType] = useState<"income" | "expense">("expense");
  const [method, setMethod] = useState<"cash" | "transfer">("cash");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { api("/api/pos/movements").then(setList).catch(() => {}); }, []);
  useEffect(load, [load, refreshKey]);

  const save = async () => {
    setBusy(true); setErr("");
    try {
      await api("/api/pos/movements", { method: "POST", body: JSON.stringify({ type, method, amount: parseNum(amount), reason }) });
      setAmount(""); setReason(""); load(); onChange();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="mov-grid">
      <div style={card}>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Nuevo movimiento</h3>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          <button onClick={() => setType("expense")} style={seg(type === "expense")}>Retiro / gasto</button>
          <button onClick={() => setType("income")} style={seg(type === "income")}>Ingreso</button>
        </div>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          <button onClick={() => setMethod("cash")} style={seg(method === "cash")}>Efectivo</button>
          <button onClick={() => setMethod("transfer")} style={seg(method === "transfer")}>Transferencia</button>
        </div>
        <label style={label}>MONTO</label>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0" style={{ ...inp, marginBottom: 10 }} />
        <label style={label}>MOTIVO</label>
        <input value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()}
          placeholder={type === "expense" ? "Ej: pago de flete, retiro del dueño" : "Ej: cambio agregado a la caja"} style={inp} />
        {err && <p style={{ color: "#ef4444", fontSize: 12, marginTop: 8 }}>{err}</p>}
        <button onClick={save} disabled={busy || !amount || !reason.trim()}
          style={{ ...btn(type === "expense" ? "amber" : "green"), width: "100%", marginTop: 12, padding: 11, opacity: busy || !amount || !reason.trim() ? .5 : 1 }}>
          {busy ? "Guardando…" : type === "expense" ? "Registrar retiro" : "Registrar ingreso"}
        </button>
      </div>

      <div style={card}>
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>Movimientos del turno</h3>
        {list.length === 0 ? <p style={{ fontSize: 13, color: "#999" }}>Sin movimientos.</p> : list.map((m) => (
          <div key={m.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderBottom: "1px solid #f3f4f6" }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 600 }}>{m.reason}</p>
              <p style={{ fontSize: 11, color: "#888" }}>{fmtWhen(m.created_at)} · {m.method === "cash" ? "Efectivo" : "Transferencia"}</p>
            </div>
            <span style={{ fontWeight: 700, color: m.type === "income" ? "#059669" : "#d97706" }}>
              {m.type === "income" ? "+" : "−"} {fmt(m.amount)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// CIERRE DE CAJA CON ARQUEO
// ═══════════════════════════════════════════════════════════════════
export function CloseCash({ summary, onClose, onClosed }: { summary: Summary; onClose: () => void; onClosed: (s: Summary) => void }) {
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const diff = counted === "" ? null : r2(parseNum(counted) - summary.expected_cash);

  const close = async () => {
    setBusy(true); setErr("");
    try {
      const res = await api("/api/pos/session/close", { method: "POST", body: JSON.stringify({ counted_cash: parseNum(counted), notes }) });
      onClosed(res);
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };

  return (
    <Modal onClose={onClose}>
      <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>Cerrar caja</h3>
      <div style={{ background: "#f9fafb", borderRadius: 10, padding: "8px 14px", marginBottom: 14 }}>
        <Row k="Efectivo inicial" v={fmt(summary.session.opening_amount)} />
        <Row k="Ventas en efectivo" v={`+ ${fmt(summary.cash_sales)}`} />
        {summary.cash_in > 0 && <Row k="Ingresos en efectivo" v={`+ ${fmt(summary.cash_in)}`} />}
        {summary.cash_out > 0 && <Row k="Retiros en efectivo" v={`− ${fmt(summary.cash_out)}`} />}
        <div style={{ borderTop: "1px solid #e5e7eb", marginTop: 4 }}><Row k="Efectivo esperado" v={fmt(summary.expected_cash)} strong /></div>
        <Row k="Transferencias (no se cuentan)" v={fmt(summary.expected_transfer)} />
        <Row k={`Total vendido (${summary.sales_count} ventas)`} v={fmt(summary.sales_total)} />
      </div>

      <label style={label}>EFECTIVO CONTADO EN CAJA</label>
      <input value={counted} onChange={(e) => setCounted(e.target.value)} inputMode="decimal" autoFocus placeholder="0" style={{ ...inp, fontSize: 18, fontWeight: 700 }} />
      {diff !== null && (
        <p style={{ fontSize: 14, fontWeight: 700, marginTop: 6, color: diff === 0 ? "#059669" : diff > 0 ? "#d97706" : "#ef4444" }}>
          {diff === 0 ? "✓ La caja cierra justa" : diff > 0 ? `Sobran ${fmt(diff)}` : `Faltan ${fmt(-diff)}`}
        </p>
      )}
      <label style={{ ...label, marginTop: 12 }}>OBSERVACIONES <span style={{ fontWeight: 400, color: "#999" }}>(opcional)</span></label>
      <input value={notes} onChange={(e) => setNotes(e.target.value)} style={inp} />
      {err && <p style={{ color: "#ef4444", fontSize: 12, marginTop: 8 }}>{err}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
        <button onClick={onClose} style={{ ...btn("gray"), flex: 1 }}>Cancelar</button>
        <button onClick={close} disabled={busy || counted === ""} style={{ ...btn("primary"), flex: 1, opacity: busy || counted === "" ? .5 : 1 }}>
          {busy ? "Cerrando…" : "Confirmar cierre"}
        </button>
      </div>
    </Modal>
  );
}


// ─── Estilos de Ventas y Caja ───────────────────────────────────────
export const POS_CSS = `
  .caja{max-width:1280px;margin:0 auto}
  .page-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px}

  /* Estructura: columna izquierda (números) + área principal */
  .caja-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
  .caja-side{display:flex;flex-direction:column;gap:12px;min-width:0}
  .caja-main{min-width:0}
  .kpi-stack{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;padding:14px 16px !important}
  .caja-views{display:flex;gap:6px;overflow-x:auto}

  /* Venta: buscador + carrito | cobro */
  .pos-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
  .pos-left{display:grid;gap:12px;align-content:start;min-width:0}
  .mov-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;align-items:start}
  .sale-total{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:12px;padding:12px 16px;border-radius:11px;background:linear-gradient(135deg,rgba(0,180,216,.08),rgba(0,180,216,.14));border:1px solid rgba(0,180,216,.25)}
  .st-info{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:#555}
  .st-info b{color:#1a1a1a}
  .st-total{display:flex;align-items:baseline;gap:10px;margin-left:auto}
  .st-total span{font-size:13px;font-weight:800;color:#0e7490;letter-spacing:.06em}
  .st-total strong{font-size:32px;font-weight:800;color:#0891b2;line-height:1;white-space:nowrap}
  @media(max-width:520px){ .st-total strong{font-size:26px} }
  .pos-search{position:relative;min-width:0}
  .results{position:absolute;left:0;right:0;top:calc(100% + 4px);background:#fff;border:1px solid #e5e7eb;border-radius:10px;z-index:40;max-height:min(70vh,560px);overflow-y:auto;box-shadow:0 12px 28px rgba(0,0,0,.14)}
  /* Resultados: nombre completo (sin cortar), filas compactas para que entren más */
  .res-row{display:grid;grid-template-columns:30px minmax(0,1fr) auto auto;align-items:center;gap:4px 10px;padding:5px 12px;border-bottom:1px solid #f3f4f6;cursor:pointer;background:#fff}
  .res-row.on{background:rgba(0,180,216,.1)}
  .res-row.off{opacity:.5;cursor:not-allowed}
  .res-img{width:30px;height:30px;border-radius:6px;background:#f3f4f6;overflow:hidden}
  .res-img img{width:100%;height:100%;object-fit:cover;display:block}
  .res-txt{min-width:0}
  .res-name{font-size:13px;font-weight:600;line-height:1.25;overflow-wrap:anywhere}
  .res-meta{font-size:11px;color:#9ca3af;line-height:1.3}
  .res-stock{font-size:11.5px;font-weight:600;white-space:nowrap;text-align:right}
  .res-price{font-size:14px;font-weight:700;color:#0891b2;white-space:nowrap;text-align:right;min-width:84px}
  @media(max-width:640px){
    .res-row{grid-template-columns:30px minmax(0,1fr) auto;padding:6px 10px}
    .res-stock{grid-column:2;grid-row:2;text-align:left;margin-top:-2px}
    .res-price{grid-row:1/3;grid-column:3;min-width:0}
    .res-img{grid-row:1/3}
  }
  .cart-line{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #f3f4f6;flex-wrap:wrap}
  .pill{display:inline-block;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:600}
  .tbl{width:100%;border-collapse:collapse;font-size:13px}
  .tbl th{text-align:left;font-size:11px;color:#888;font-weight:600;text-transform:uppercase;padding:8px 10px;border-bottom:1px solid #e5e7eb;white-space:nowrap}
  .tbl td{padding:9px 10px;border-bottom:1px solid #f3f4f6;white-space:nowrap}
  .mo{position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.5);backdrop-filter:blur(4px);display:flex;align-items:flex-end;justify-content:center}
  .mb{color:#1a1a1a;background:#fff;border:1px solid #e5e7eb;border-radius:20px 20px 0 0;padding:24px;width:100%;max-width:480px;max-height:92vh;overflow-y:auto}
  .caja button{transition:background .15s,border-color .15s,opacity .15s}
  .caja button:hover:not(:disabled){filter:brightness(.97)}
  .caja button:disabled{cursor:not-allowed}
  .caja input:focus{border-color:#00B4D8 !important;box-shadow:0 0 0 3px rgba(0,180,216,.12)}
  @media(min-width:640px){.mo{align-items:center;padding:16px}.mb{border-radius:18px}}
  @media(min-width:640px) and (max-width:1023px){ .kpi-stack{grid-template-columns:repeat(4,minmax(0,1fr))} }
  @media(min-width:768px){ .mov-grid{grid-template-columns:minmax(0,360px) minmax(0,1fr)} }

  /* Computadora: todo entra en una pantalla
     izquierda = números en vertical · centro = buscador + carrito · derecha = cobro */
  @media(min-width:1024px){
    .caja-layout{grid-template-columns:210px minmax(0,1fr);align-items:start}
    .caja-side{position:sticky;top:calc(var(--adm-top-h, 0px) + 16px)}
    .caja-main .lc{margin:0}
    .kpi-stack{grid-template-columns:minmax(0,1fr);gap:0;padding:4px 16px !important}
    .kpi-row{padding:9px 0;border-bottom:1px solid #f3f4f6}
    .caja-side{gap:10px}
    .view-btn{padding:9px 14px !important}
    .kpi-row:last-child{border-bottom:none}
    .caja-views{flex-direction:column;overflow:visible}
    .view-btn{text-align:left}
    .pos-grid{grid-template-columns:minmax(0,1fr) 330px;height:calc(100vh - var(--adm-top-h, 0px) - 72px);min-height:480px}
    /* Buscador y total en la misma fila: deja más lugar para la lista de productos */
    .pos-top{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 14px !important}
    .pos-top .pos-search{position:static}
    .pos-top .results{left:14px;right:14px;top:calc(100% - 6px);max-height:calc(100vh - var(--adm-top-h, 0px) - 170px)}
    .pos-top .sale-total{margin-top:0;padding:6px 14px;flex-wrap:nowrap;gap:14px}
    .pos-top .st-info{flex-direction:column;gap:0;font-size:12px;line-height:1.35;white-space:nowrap}
    .pos-top .st-total strong{font-size:26px}
    .pos-top .st-total span{font-size:12px}
    /* Carrito compacto: entran 10–12 productos en una notebook */
    .pos-cart .cart-head{padding:8px 16px}
    .pos-cart .cart-row{padding:3px 16px}
    .pos-cart .cart-row.cart-th{padding-top:5px;padding-bottom:5px}
    .pos-cart .cart-qty{height:25px}
    .pos-cart .cart-x{width:24px;height:24px}
    .pos-left{display:flex;flex-direction:column;min-height:0}
    .pos-left > :first-child{flex-shrink:0}
    .pos-cart{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
    .cart-line{flex-wrap:nowrap}
    .pos-pay{overflow-y:auto;min-height:0}
  }
  /* Notebooks chicas: columnas laterales un poco más angostas */
  @media(min-width:1024px) and (max-width:1279px){
    .caja-layout{grid-template-columns:180px minmax(0,1fr)}
    .pos-grid{grid-template-columns:minmax(0,1fr) 300px}
  }
  .side-note{font-size:12px;color:#666;line-height:1.4}
  /* Ventas del turno */
  .sl-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-bottom:12px}
  .sl-sum > div{background:#f8fafc;border:1px solid #eef2f6;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;min-width:0}
  .sl-sum > div.main{background:rgba(0,180,216,.08);border-color:rgba(0,180,216,.25)}
  .sl-sum > div.void{background:#fef2f2;border-color:#fecaca}
  .sl-sum span{font-size:11px;font-weight:700;color:#667085;text-transform:uppercase;letter-spacing:.03em}
  .sl-sum b{font-size:19px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sl-sum small{font-size:11px;color:#98a2b3}
  .sl-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
  .sl-table{border:1px solid #eef0f3;border-radius:10px;overflow:hidden}
  .sl-row{display:grid;grid-template-columns:56px 96px minmax(0,1.4fr) minmax(0,1.4fr) 100px 120px 222px;gap:10px;align-items:center;padding:9px 12px;font-size:13px;cursor:pointer}
  .sl-th{background:#fafbfc;font-size:11px;font-weight:700;color:#98a2b3;text-transform:uppercase;letter-spacing:.03em;cursor:default;border-bottom:1px solid #eef0f3}
  .sl-item{border-bottom:1px solid #f3f4f6}
  .sl-item:last-child{border-bottom:0}
  .sl-item:hover .sl-row:not(.sl-th){background:#fafcff}
  .sl-item.open{background:#f8fbff}
  .sl-item.voided .sl-row{opacity:.55}
  .sl-item.voided .sl-total{text-decoration:line-through}
  .sl-row .r{text-align:right}
  .sl-id{font-weight:800}
  .sl-muted{color:#888;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sl-cli{font-weight:600;color:#0e7490;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sl-cli i{color:#98a2b3;font-weight:500}
  .sl-cli em{font-style:normal;font-size:10px;font-weight:800;margin-left:6px;padding:1px 6px;border-radius:5px;background:rgba(139,92,246,.12);color:#7c3aed}
  .sl-cli em.v{background:rgba(239,68,68,.12);color:#ef4444}
  .sl-prods{color:#444;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sl-total{font-weight:800;font-size:14px;white-space:nowrap}
  .sl-acts{display:flex;gap:5px;justify-content:flex-end;align-items:center}
  .sl-acts button{border-radius:7px;padding:5px 9px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;border:1px solid #e5e7eb;background:#fff;color:#344054;white-space:nowrap;display:inline-flex;align-items:center;gap:5px;line-height:1.2}
  .sl-acts .sl-print{padding:5px 8px;color:#475467}
  .sl-acts .sl-print:hover{background:#f2f4f7}
  .sl-acts .sl-wa{background:#dcfce7;border-color:#86efac;color:#15803d}
  .sl-print2{display:flex;gap:8px;flex-wrap:wrap;padding-top:8px}
  .ed-items{border:1px solid #e5e7eb;border-radius:10px;max-height:34vh;overflow-y:auto}
  .ed-item{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:8px;align-items:center;padding:7px 10px;border-bottom:1px solid #f1f5f9;font-size:13px}
  .ed-item:last-child{border-bottom:0}
  .ed-item .q{color:#667085;font-weight:600}
  .ed-item .p{font-weight:700;white-space:nowrap}
  .ed-item button{padding:4px 9px;border-radius:7px;border:1px solid #fecaca;background:#fff;color:#b91c1c;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}
  .ed-item button:hover{background:#fef2f2}
  .pos-cobrar-wa{width:100%;margin-top:10px;padding:13px 14px;border-radius:10px;border:2px solid #22c55e;background:#f0fdf4;color:#15803d;
    font-size:15px;font-weight:800;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:8px}
  .pos-cobrar-wa:not(:disabled):hover{background:#dcfce7}
  .ped-banner{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;padding:12px 14px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:13.5px;margin-bottom:10px}
  .ped-banner.err{background:#fef2f2;border-color:#fecaca;color:#b91c1c}
  .ped-sub{font-size:12.5px;color:#334155;margin-top:3px}
  .ped-warn{font-size:12.5px;color:#92400e;margin-top:4px}
  .ped-x{flex:none;padding:6px 10px;border-radius:8px;border:1px solid #bfdbfe;background:#fff;color:#1e3a8a;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit}
  .sl-range{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
  .sl-dates{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#667085;margin-left:auto}
  .sl-dates input{width:142px}
  .sl-more{display:block;margin:12px auto 4px;padding:9px 18px;border-radius:10px;border:1px solid #d0d5dd;background:#fff;font-size:13.5px;font-weight:600;font-family:inherit;cursor:pointer}
  @media(max-width:640px){.sl-dates{margin-left:0;width:100%}.sl-dates input{flex:1;width:auto;min-width:0}}
  .sl-print2 button{padding:7px 12px;border-radius:8px;border:1px solid #d0d5dd;background:#fff;font-weight:700;font-size:12.5px;cursor:pointer;font-family:inherit;color:#344054}
  .sl-print2 button:hover{border-color:#1c5799;color:#0f4c8a}
  .sl-print2 button.red{color:#b91c1c;border-color:#fecaca;background:#fef2f2}
  .sl-print2 button.red:hover{border-color:#ef4444;color:#991b1b}
  .sl-xitem{padding:2px 8px;border-radius:6px;border:1px solid #fecaca;background:#fff;color:#b91c1c;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit;justify-self:end}
  .sl-xitem:hover{background:#fef2f2;border-color:#ef4444}
  .sl-hint{font-size:11.5px;color:#98a2b3;margin-top:2px}
  .sl-acts .sl-wa.sent{background:#f2f4f7;border-color:#d0d5dd;color:#16a34a;cursor:default;opacity:1}
  .sl-acts .red{background:#fef2f2;border-color:#fecaca;color:#dc2626}
  .sl-chev{color:#98a2b3;font-size:12px;width:12px;text-align:center}
  .sl-detail{padding:4px 12px 12px 170px;display:grid;gap:4px}
  .sl-line{display:grid;grid-template-columns:minmax(0,1fr) 140px 104px 78px;gap:10px;font-size:13px;align-items:center}
  .sl-line b{text-align:right;white-space:nowrap}
  .sl-line > span:first-child{overflow-wrap:anywhere;line-height:1.3}
  @media(max-width:900px){
    .sl-th{display:none}
    .sl-row{grid-template-columns:auto auto minmax(0,1fr) auto;row-gap:4px}
    .sl-prods{grid-column:1 / -1;order:5}
    .sl-row > :nth-child(5){display:none}
    .sl-acts{grid-column:1 / -1;order:6;justify-content:flex-start}
    .sl-detail{padding-left:12px}
    /* Celular: el nombre ocupa todo el ancho (completo, sin cortarse) y abajo van cantidad × precio, subtotal y Anular */
    .sl-line{grid-template-columns:minmax(0,1fr) auto 84px;row-gap:4px;padding:6px 0;border-bottom:1px solid #f1f3f5}
    .sl-line:last-child{border-bottom:0}
    .sl-line > span:first-child{grid-column:1 / -1;font-weight:600;color:#1a1a1a}
    .sl-line .sl-muted{grid-column:1}
    .sl-line b{grid-column:2}
    .sl-line .sl-xitem{grid-column:3;justify-self:stretch;text-align:center;padding:6px 4px;font-size:12px}
  }
  /* Tabla de la venta actual: compacta, para ver muchos productos */
  .cart-head{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #eef0f3}
  .cart-table{overflow-y:auto;min-height:0;flex:1}
  .cart-row{display:grid;grid-template-columns:minmax(0,1fr) 112px 140px 104px 30px;gap:8px;align-items:center;padding:6px 16px;border-bottom:1px solid #f3f4f6;font-size:13px}
  .cart-row.flash{background:#ecfeff}
  .cart-th{position:sticky;top:0;z-index:1;background:#fafbfc;font-size:11px;font-weight:700;color:#98a2b3;text-transform:uppercase;letter-spacing:.03em;padding-top:7px;padding-bottom:7px}
  .cart-row .r{text-align:right}
  .cart-row .c{text-align:center}
  .cart-name{min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.25;font-weight:600;color:#1a1a1a}
  .cart-name b{color:#98a2b3;font-weight:600;margin-right:2px}
  .cart-name small{margin-left:8px;font-size:11px;font-weight:500;color:#aaa}
  .cart-qty{display:flex;align-items:center;justify-content:center;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;height:30px}
  .cart-qty button{width:30px;height:100%;border:0;background:#f8f9fb;font-size:15px;cursor:pointer;color:#344054}
  .cart-qty button:disabled{color:#d0d5dd;cursor:default}
  .cart-qty input{width:42px;height:100%;border:0;border-left:1px solid #e5e7eb;border-right:1px solid #e5e7eb;text-align:center;font-weight:700;font-size:14px;font-family:inherit}
  .cart-unit{color:#667085;white-space:nowrap}
  .cart-price{display:flex;align-items:center;justify-content:flex-end;gap:4px;min-width:0}
  .cart-list{flex:0 0 auto;height:28px;min-width:38px;padding:0 6px;border-radius:7px;border:1px solid #bcd2ea;background:#e8f1fb;color:#0f4c8a;font-size:11px;font-weight:800;cursor:pointer;font-family:inherit}
  .cart-list.may{background:#f3e8ff;border-color:#d8b4fe;color:#7c3aed}
  .cart-pin{width:84px;min-width:0;height:28px;border:1px solid #e5e7eb;border-radius:7px;text-align:right;padding:0 7px;font-size:13px;font-weight:600;color:#344054;font-family:inherit}
  .cart-pin.edited{border-color:#f59e0b;background:#fffbeb;color:#92400e}
  .cart-sub{font-weight:800;white-space:nowrap}
  .cart-x{width:28px;height:28px;border:0;border-radius:7px;background:#fef2f2;color:#ef4444;cursor:pointer;font-size:12px}
  @media(max-width:640px){
    .cart-row{grid-template-columns:auto minmax(0,1fr) auto 30px;row-gap:5px;padding:8px 12px}
    .cart-th{display:none}
    .cart-name{grid-column:1 / -1;white-space:normal}
    .cart-unit::after{content:" c/u"}
  }
  .state{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px}
  .state.on{background:rgba(16,185,129,.12);color:#047857}
  .state.off{background:#f2f4f7;color:#667085}
  .state .dot{width:7px;height:7px;border-radius:50%;background:currentColor}
  .keys{font-size:11px;color:#9ca3af;line-height:1.7}
  /* Últimas ventas: solo en la compu (columna izquierda) */
  .ult{display:none}
  @media(min-width:1024px){
    .ult{display:block;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:8px 10px}
    .ult-h{display:flex;justify-content:space-between;align-items:center;font-size:12.5px;margin-bottom:4px}
    .ult-h button{border:0;background:none;color:#0f4c8a;font-weight:700;font-size:11.5px;cursor:pointer;font-family:inherit;padding:0}
    .ult-empty{font-size:12px;color:#98a2b3;padding:4px 0}
    .ult-r{padding:6px 0;border-top:1px solid #f0f2f5}
    .ult-r.v .ult-t b{text-decoration:line-through;color:#98a2b3}
    .ult-t{display:flex;justify-content:space-between;gap:6px;font-size:12px;color:#667085}
    .ult-t b{color:#101828;font-size:13px}
    .ult-b{display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:2px}
    .ult-c{font-size:11.5px;color:#475467;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
    .ult-a{display:flex;gap:4px;flex:0 0 auto;align-items:center}
    .ult-a button{border:1px solid #d0d5dd;background:#fff;border-radius:6px;height:22px;min-width:24px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;color:#475467;font-weight:700;font-size:10.5px;font-family:inherit;padding:0 6px}
    .ult-a button.wa{background:#dcfce7;border-color:#86efac;color:#15803d}
    .ult-ok{font-size:10.5px;font-weight:700;color:#16a34a}
  }
  .keys kbd{font:700 10px ui-monospace,monospace;border:1px solid #e5e7eb;border-bottom-width:2px;border-radius:5px;padding:0 5px;color:#666;background:#fff}
`;
