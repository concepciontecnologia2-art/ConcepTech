"use client";
// ═══════════════════════════════════════════════════════════════════
// CONTABILIDAD — /admin/contabilidad  (solo administrador)
// Ventas, costo, ganancia, gastos y cierres de caja del período elegido.
// ═══════════════════════════════════════════════════════════════════
import { useState, useEffect, useCallback } from "react";
import { SalesList, POS_CSS } from "@/components/admin/pos";
import Perdidas from "@/components/admin/Perdidas";

const fmt = (n: number) => {
  const v = n || 0;
  const dec = Number.isInteger(Math.round(v * 100) / 100) ? 0 : 2;
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
};
const pct = (n: number) => `${Math.round((n || 0) * 100)}%`;
const fmtDT = (s: string) => new Date(s).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const dayLabel = (s: string, long = false) =>
  new Date(s + "T12:00:00").toLocaleDateString("es-AR", long ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "numeric" });

// Fechas en hora local (Argentina)
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
type Preset = "hoy" | "ayer" | "semana" | "mes" | "mes-ant" | "custom";
function rangeOf(p: Preset): [string, string] {
  const t = new Date(); t.setHours(12, 0, 0, 0);
  const d = (offset: number) => { const x = new Date(t); x.setDate(x.getDate() + offset); return x; };
  if (p === "hoy") return [iso(t), iso(t)];
  if (p === "ayer") return [iso(d(-1)), iso(d(-1))];
  if (p === "semana") { const dow = (t.getDay() + 6) % 7; return [iso(d(-dow)), iso(t)]; }
  if (p === "mes") return [iso(new Date(t.getFullYear(), t.getMonth(), 1, 12)), iso(t)];
  const first = new Date(t.getFullYear(), t.getMonth() - 1, 1, 12), last = new Date(t.getFullYear(), t.getMonth(), 0, 12);
  return [iso(first), iso(last)];
}

type Data = {
  sales: { count: number; total: number; discount: number; voided_count: number; voided_total: number; units: number; avg_ticket: number };
  payments: { cash: number; transfer: number };
  cost: number; gross_profit: number; margin: number; net: number; losses?: { count: number; units: number; cost: number };
  missing_cost: { units: number; sales: number };
  movements: { income: number; expense: number; list: { id: number; type: string; method: string; amount: number; reason: string; created_at: string }[] };
  web: { count: number; total: number; pending: number };
  byDay: { day: string; total: number; count: number; cost: number; expense: number }[];
  bySeller: { seller: string; count: number; total: number }[];
  byCategory: { category: string; units: number; total: number; cost: number }[];
  topProducts: { name: string; units: number; total: number; cost: number | null }[];
  capital: { cost_value: number; retail_value: number; wholesale_value: number; units: number; products: number;
             no_cost_products: number; no_cost_units: number; no_cost_retail: number; no_wholesale_products: number;
             byCategory: { category: string; units: number; cost_value: number; retail_value: number; wholesale_value: number }[] };
  patrimonio: { efectivo: number; por_llegar: number; updated_at: string | null;
                pedidos_enviados: { units: number; orders: number; cost_value: number; no_cost_units: number } };
  sessions: { id: number; opened_at: string; closed_at: string; opened_by: string | null; closed_by: string | null; sales_total: number; sales_count: number;
              expected_cash: number; counted_cash: number; difference: number; notes: string | null }[];
};

// ─── PATRIMONIO TOTAL = efectivo + mercadería disponible (al costo) + mercadería por llegar ───
// Efectivo y "por llegar" los carga el dueño a mano; la mercadería disponible sale del stock.
function Patrimonio({ p, disponible, sinCosto, onSaved }: {
  p: Data["patrimonio"]; disponible: number; sinCosto: number; onSaved: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [ef, setEf] = useState(""); const [pl, setPl] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  // Acepta "1.500.000", "1500000", "1.500.000,50" y "1500000.50"
  const num = (raw: string) => {
    let t = raw.replace(/[^0-9.,]/g, "");
    const lc = t.lastIndexOf(","), ld = t.lastIndexOf(".");
    if (lc > -1 && ld > -1) t = lc > ld ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
    else if (lc > -1) t = t.replace(",", ".");
    else if (/\.\d{3}$/.test(t)) t = t.replace(/\./g, "");
    const n = Number(t); return t && Number.isFinite(n) ? n : NaN;
  };
  const open = () => { setEf(p.efectivo ? String(p.efectivo).replace(".", ",") : ""); setPl(p.por_llegar ? String(p.por_llegar).replace(".", ",") : ""); setErr(""); setEdit(true); };
  const save = async () => {
    const e = ef.trim() ? num(ef) : 0, l = pl.trim() ? num(pl) : 0;
    if (!(e >= 0) || !(l >= 0)) { setErr("Revisá los montos"); return; }
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/contabilidad/patrimonio", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ efectivo: e, por_llegar: l }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      setEdit(false); onSaved();
    } catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  };
  const total = p.efectivo + disponible + p.por_llegar;
  const pe = p.pedidos_enviados;
  return (
    <div className="ct-pat">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div className="k">Patrimonio total · hoy</div>
          <div className="ct-pat-tot">{fmt(total)}</div>
          <div className="s">Efectivo + mercadería disponible + mercadería por llegar</div>
        </div>
        {!edit && <button className="ct-cap-btn" onClick={open}>Cargar efectivo / por llegar</button>}
      </div>
      {!edit ? (
        <div className="ct-pat-grid">
          <div className="ct-cap-tot"><div className="k">Efectivo</div><div className="v">{fmt(p.efectivo)}</div><div className="s">{p.efectivo ? "Cargado a mano" : "Sin cargar"}</div></div>
          <div className="ct-cap-tot"><div className="k">Mercadería disponible</div><div className="v">{fmt(disponible)}</div><div className="s">Activos: stock × costo{sinCosto > 0 ? ` (${sinCosto} sin costo)` : ""}</div></div>
          <div className="ct-cap-tot"><div className="k">Mercadería por llegar</div><div className="v">{fmt(p.por_llegar)}</div><div className="s">{p.por_llegar ? "Cargado a mano" : "Sin cargar"}</div></div>
        </div>
      ) : (
        <div className="ct-pat-form">
          <label><span>Efectivo ($)</span><input autoFocus value={ef} onChange={(e) => setEf(e.target.value)} inputMode="decimal" placeholder="0" /></label>
          <label><span>Mercadería por llegar ($)</span><input value={pl} onChange={(e) => setPl(e.target.value)} inputMode="decimal" placeholder="0" />
            {pe.units > 0 && (
              <small>Pedidos a proveedores enviados sin recibir: {pe.units} u. en {pe.orders} {pe.orders === 1 ? "pedido" : "pedidos"}
                {pe.cost_value > 0 && <> · ≈ {fmt(pe.cost_value)} al costo <button type="button" onClick={() => setPl(String(Math.round(pe.cost_value)))}>Usar este valor</button></>}
                {pe.no_cost_units > 0 && <> · {pe.no_cost_units} u. sin costo cargado</>}
              </small>
            )}
          </label>
          {err && <p className="ct-pat-err">{err}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="ct-cap-btn" onClick={() => setEdit(false)} disabled={busy}>Cancelar</button>
            <button className="ct-cap-btn ok" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</button>
          </div>
        </div>
      )}
      {p.updated_at && !edit && <div className="s" style={{ marginTop: 6 }}>Última actualización: {new Date(p.updated_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</div>}
    </div>
  );
}

const CSS = `
  .ct{display:flex;flex-direction:column;gap:14px}
  .ct-tabs{display:flex;gap:4px;border-bottom:1px solid #e5e7eb;margin:2px 0 4px}
  .ct-tabs button{padding:9px 14px;border:0;background:none;font-family:inherit;font-size:14px;font-weight:600;color:#667085;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px}
  .ct-tabs button.on{color:#db2777;border-bottom-color:#db2777}
  .ct-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap}
  .ct-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .ct-copia{display:block;margin-top:6px;font-size:12px;font-weight:600}
  .ct-copia.ok{color:#047857}
  .ct-copia.mal{color:#b91c1c;background:#fef2f2;border:1px solid #fecaca;padding:5px 9px;border-radius:8px;width:fit-content;max-width:100%}
  .ct-copia.gris{color:#9ca3af;font-weight:500}
  .ct-backup{margin-top:8px;padding:6px 12px;border-radius:9px;border:1px solid #bbf7d0;background:#f0fdf4;color:#047857;font-size:12.5px;font-weight:600;font-family:inherit;cursor:pointer}
  .ct-backup:hover:not(:disabled){background:#dcfce7}
  .ct-backup:disabled{opacity:.6;cursor:default}
  .ct-chip{padding:7px 12px;border-radius:9px;border:1px solid #e5e7eb;background:#fff;font-size:13px;font-weight:600;font-family:inherit;color:#555;cursor:pointer}
  .ct-chip.on{border-color:rgba(0,180,216,.5);background:rgba(0,180,216,.1);color:#0891b2}
  .ct-date{padding:6px 9px;border:1px solid #e5e7eb;border-radius:9px;font-family:inherit;font-size:13px;background:#fff}
  .ct-card{background:#fff;border:1px solid #eaecf0;border-radius:15px;padding:16px 18px;min-width:0}
  .ct-card h3{font-size:15px;font-weight:700}
  .ct-card .sub{font-size:12px;color:#98a2b3;margin-top:1px}
  .ct-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .ct-kpi{background:#fff;border:1px solid #eaecf0;border-radius:14px;padding:13px 15px;min-width:0}
  .ct-kpi .k{font-size:11px;font-weight:700;color:#98a2b3;text-transform:uppercase;letter-spacing:.05em}
  .ct-kpi .v{font-size:22px;font-weight:800;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ct-kpi .s{font-size:12px;color:#667085;margin-top:2px}
  .ct-kpi.hl{background:linear-gradient(135deg,#0e7490,#0891b2);border-color:transparent;color:#fff}
  .ct-kpi.hl .k,.ct-kpi.hl .s{color:rgba(255,255,255,.8)}
  .ct-kpi.act{background:linear-gradient(135deg,#0f3a6b,#1c5799);border-color:transparent;color:#fff}
  .ct-kpi.act .k,.ct-kpi.act .s{color:rgba(255,255,255,.82)}
  .ct-kpi.act{grid-column:span 2}.ct-kpi.act .v{font-size:26px}
  @media(min-width:700px) and (max-width:1099px){ .ct-kpi.act{grid-column:1 / -1} }
  @media(max-width:699px){ .ct-kpi .v{font-size:18px} .ct-kpi.act .v{font-size:24px} }
  .ct-warn{padding:10px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;font-size:13px;color:#92400e}
  .ct-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
  .ct-tbl{width:100%;border-collapse:collapse;font-size:13px}
  .ct-tbl th{text-align:left;font-size:11px;color:#98a2b3;font-weight:700;text-transform:uppercase;padding:8px 8px;border-bottom:1px solid #eaecf0;white-space:nowrap}
  .ct-tbl td{padding:8px;border-bottom:1px solid #f2f4f7;white-space:nowrap}
  .ct-tbl td.n,.ct-tbl th.n{text-align:right}
  .ct-tbl td.name{white-space:normal;min-width:140px}
  .ct-scroll{overflow-x:auto;margin-top:10px}
  .ct-split{display:flex;gap:3px;height:12px;border-radius:6px;overflow:hidden;background:#f2f4f7;margin-top:12px}
  .ct-legend{display:flex;justify-content:space-between;gap:10px;margin-top:10px;font-size:13px;flex-wrap:wrap}
  .ct-sw{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px}
  .ct-empty{font-size:13px;color:#98a2b3;padding:18px 0;text-align:center}
  .ct-tip{position:absolute;transform:translateX(-50%);background:#101828;color:#fff;border-radius:9px;padding:7px 10px;font-size:12px;white-space:nowrap;pointer-events:none;z-index:5}
  .ct-tip span{color:#c7c9d1}
  .ct-cap{background:linear-gradient(135deg,#0f172a,#1e3a5f);color:#fff;border-radius:16px;padding:18px 20px;display:grid;gap:14px}
  .ct-cap .k{font-size:11px;font-weight:700;color:rgba(255,255,255,.7);text-transform:uppercase;letter-spacing:.06em}
  .ct-cap-big{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}
  .ct-cap-tot{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:14px 16px;min-width:0}
  .ct-cap-tot.main{background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.3)}
  .ct-cap-tot .v{font-size:clamp(20px,2.4vw,28px);font-weight:800;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
  .ct-cap-tot .s{font-size:11px;color:rgba(255,255,255,.65);margin-top:2px}
  .ct-cap-warn{font-size:12px;color:#fde68a}
  .ct-pat{background:linear-gradient(135deg,#0f3a6b,#1c5799);color:#fff;border-radius:16px;padding:18px 20px}
  .ct-pat .k{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:rgba(255,255,255,.8)}
  .ct-pat .s{font-size:11.5px;color:rgba(255,255,255,.7)}
  .ct-pat-tot{font-size:clamp(26px,3.4vw,38px);font-weight:800;margin:2px 0;font-variant-numeric:tabular-nums}
  .ct-pat-grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));margin-top:12px}
  .ct-pat-form{display:grid;gap:10px;margin-top:12px;max-width:520px}
  .ct-pat-form label{display:grid;gap:4px;font-size:12px;font-weight:700;color:rgba(255,255,255,.85)}
  .ct-pat-form input{padding:10px 12px;border-radius:9px;border:1px solid rgba(255,255,255,.35);background:#fff;color:#111;font-size:15px;font-family:inherit}
  .ct-pat-form small{font-weight:500;color:rgba(255,255,255,.75)}
  .ct-pat-form small button{margin-left:6px;border:0;background:rgba(255,255,255,.2);color:#fff;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:700;cursor:pointer;font-family:inherit}
  .ct-pat-err{color:#fecaca;font-size:12.5px;font-weight:700}
  .ct-cap-btn.ok{background:#16a34a;border-color:#16a34a}
  .ct-cap-btn{justify-self:start;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);color:#fff;border-radius:9px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}
  .ct-cap-tbl{width:100%;border-collapse:collapse;font-size:13px}
  .ct-cap-tbl th{text-align:left;font-size:11px;color:rgba(255,255,255,.6);font-weight:700;text-transform:uppercase;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.15)}
  .ct-cap-tbl td{padding:7px 8px;border-bottom:1px solid rgba(255,255,255,.08)}
  .ct-cap-tbl .n{text-align:right;white-space:nowrap}
  @media(min-width:900px){ .ct-cap{grid-template-columns:minmax(0,1fr)} .ct-cap-big{grid-template-columns:repeat(4,minmax(0,1fr))} .ct-cap-full{grid-column:1 / -1} }
  @media(min-width:700px){ .ct-kpis{grid-template-columns:repeat(3,minmax(0,1fr))} }
  @media(min-width:1100px){
    .ct-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}
    .ct-grid.two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
    .ct-grid.wide{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
  }

  /* ── Versión compacta: Patrimonio y Capital ocupan menos lugar al entrar ── */
  .ct-pat,.ct-cap{padding:12px 16px;border-radius:14px}
  .ct-cap{gap:8px}
  .ct-pat .k,.ct-cap .k{font-size:10.5px}
  .ct-pat-tot{font-size:clamp(22px,2.4vw,28px);line-height:1.15}
  .ct-pat-grid{gap:8px;margin-top:8px}
  .ct-cap-big{gap:8px}
  .ct-cap-tot{padding:8px 12px;border-radius:10px}
  .ct-cap-tot .v{font-size:clamp(16px,1.6vw,20px);margin-top:1px}
  .ct-cap-tot .s{font-size:10.5px;margin-top:0}
  .ct-cap-warn{font-size:11.5px}
  .ct-cap-btn{padding:5px 10px;font-size:11.5px}
  .ct-kpi.act{grid-column:auto}.ct-kpi.act .v{font-size:22px}
  @media(max-width:699px){
    /* en el celular: cada dato en un renglón (nombre a la izquierda, monto a la derecha) */
    .ct-chips{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:0 -2px;padding:0 2px 2px}
    .ct-chips::-webkit-scrollbar{display:none}
    .ct-chip{white-space:nowrap;flex:none;padding:6px 10px;font-size:12.5px}
    .ct-pat-grid,.ct-cap-big{grid-template-columns:minmax(0,1fr);gap:0;margin-top:6px}
    .ct-cap-tot,.ct-cap-tot.main{display:flex;align-items:baseline;justify-content:space-between;gap:10px;background:none;border:0;border-top:1px solid rgba(255,255,255,.14);border-radius:0;padding:7px 0}
    .ct-cap-tot .k{font-size:10.5px}
    .ct-cap-tot .v{font-size:16px;margin:0}
    .ct-cap-tot .s{display:none}
    .ct-pat-tot{font-size:26px}
    .ct-pat > div:first-child .s{display:none}
    .ct-kpi.act .v{font-size:18px}
  }
`;

function DayChart({ data }: { data: Data["byDay"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.total));
  const H = 150;
  const few = data.length <= 14;
  return (
    <div style={{ position: "relative", height: H + 26, marginTop: 14 }} onMouseLeave={() => setHover(null)}>
      <div style={{ position: "absolute", left: 0, right: 0, top: H, height: 1, background: "#eaecf0" }} />
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${data.length}, 1fr)`, height: "100%" }}>
        {data.map((d, i) => {
          const h = d.total > 0 ? Math.max(3, (d.total / max) * (H - 10)) : 0;
          const profit = Math.max(0, d.total - d.cost);
          const ph = d.total > 0 ? (profit / d.total) * h : 0;
          return (
            <div key={d.day} style={{ position: "relative" }} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <div style={{ position: "absolute", inset: "0 1px 24px", borderRadius: 6, background: hover === i ? "rgba(0,180,216,.08)" : "transparent" }} />
              <div style={{ position: "absolute", left: "50%", transform: "translateX(-50%)", top: H - h, width: few ? "min(28px,60%)" : "70%", height: h, borderRadius: "4px 4px 0 0", background: "#a5e3f0", overflow: "hidden" }}>
                <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: ph, background: "#0891b2" }} />
              </div>
              {(few || i % Math.ceil(data.length / 10) === 0 || i === data.length - 1) && (
                <div style={{ position: "absolute", left: 0, right: 0, top: H + 6, textAlign: "center", fontSize: 10, color: "#98a2b3" }}>{dayLabel(d.day)}</div>
              )}
              {hover === i && (
                <div className="ct-tip" style={{ left: "50%", bottom: 30 + h }}>
                  <div><span>{dayLabel(d.day, true)}</span></div>
                  <div>Vendido <b>{fmt(d.total)}</b> · {d.count} {d.count === 1 ? "venta" : "ventas"}</div>
                  <div>Ganancia <b>{fmt(profit)}</b></div>
                  {d.expense > 0 && <div>Gastos <b>{fmt(d.expense)}</b></div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Aviso de la copia automática: verde si se hizo en las últimas 36 h, rojo si no
function EstadoCopia({ ultima }: { ultima: { at: string; bytes: number | null } | null | undefined }) {
  if (ultima === undefined) return null; // todavía cargando o sin permiso
  if (ultima === null) return <p className="ct-copia gris">Copia automática: todavía no se hizo ninguna.</p>;
  const d = new Date(ultima.at);
  const horas = (Date.now() - d.getTime()) / 36e5;
  const tz = { timeZone: "America/Argentina/Tucuman" } as const;
  const dia = d.toLocaleDateString("es-AR", { ...tz, day: "numeric", month: "numeric" });
  const hoy = new Date().toLocaleDateString("es-AR", { ...tz, day: "numeric", month: "numeric" });
  const ayer = new Date(Date.now() - 864e5).toLocaleDateString("es-AR", { ...tz, day: "numeric", month: "numeric" });
  const hora = d.toLocaleTimeString("es-AR", { ...tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const cuando = dia === hoy ? `hoy ${hora}` : dia === ayer ? `ayer ${hora}` : `el ${dia} a las ${hora}`;
  if (horas <= 36) return <p className="ct-copia ok" title="El sistema guarda una copia completa todas las noches y conserva el último mes">✓ Copia automática al día · última: {cuando}</p>;
  return <p className="ct-copia mal">⚠ La copia automática no se hace desde {cuando}. Avisale a soporte.</p>;
}

export default function ContabilidadPage() {
  // Resumen (números del período) o Todas las ventas (listado para anular / modificar)
  const [tab, setTab] = useState<"resumen" | "ventas" | "perdidas">("resumen");
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("vista");
    if (v === "ventas" || v === "perdidas") setTab(v);
  }, []);
  const [ventasKey, setVentasKey] = useState(0);
  const [preset, setPreset] = useState<Preset>("mes");
  const [[desde, hasta], setRange] = useState<[string, string]>(() => rangeOf("mes"));
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [bajando, setBajando] = useState(false);
  // Copia automática de todas las noches: cuándo fue la última
  const [ultimaCopia, setUltimaCopia] = useState<{ at: string; bytes: number | null } | null | undefined>(undefined);
  useEffect(() => {
    fetch("/api/backup/estado", { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setUltimaCopia(d ? d.ultimo : undefined))
      .catch(() => {});
  }, []);

  // Descargar copia: un Excel con una hoja por tema (artículos, clientes, ventas…)
  const descargarCopia = async () => {
    if (bajando) return;
    setBajando(true);
    try {
      const r = await fetch("/api/backup", { credentials: "include", cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo generar la copia");
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      // Números como número (para poder sumar en Excel) y fechas como fecha; códigos y teléfonos quedan como texto
      const TEXTO = new Set(["codigo", "telefono", "whatsapp", "dni_cuit", "cuit", "numero"]);
      const fix = (k: string, v: unknown) => {
        if (typeof v !== "string" || TEXTO.has(k)) return v;
        if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
        if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v);
        return v;
      };
      for (const [name, raw] of Object.entries(d.sheets as Record<string, Record<string, unknown>[]>)) {
        const rows = raw.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, fix(k, v)])));
        const ws = rows.length ? XLSX.utils.json_to_sheet(rows, { dateNF: "dd/mm/yyyy hh:mm" }) : XLSX.utils.aoa_to_sheet([["(sin datos)"]]);
        if (rows.length) ws["!cols"] = Object.keys(rows[0]).map((k) => ({ wch: Math.min(40, Math.max(10, k.length + 2)) }));
        XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
      }
      const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Tucuman" });
      XLSX.writeFile(wb, `copia-concepcion-tecnologia-${hoy}.xlsx`);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "No se pudo generar la copia");
    } finally { setBajando(false); }
  };
  const [capOpen, setCapOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/contabilidad?desde=${desde}&hasta=${hasta}`, { credentials: "include" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Error al cargar");
      setData(d); setErr("");
    } catch (e: any) { setErr(e.message); }
    finally { setLoading(false); }
  }, [desde, hasta]);
  useEffect(() => { load(); }, [load]);

  const pick = (p: Preset) => { setPreset(p); if (p !== "custom") setRange(rangeOf(p)); };
  const presets: [Preset, string][] = [["hoy", "Hoy"], ["ayer", "Ayer"], ["semana", "Esta semana"], ["mes", "Este mes"], ["mes-ant", "Mes anterior"], ["custom", "Elegir fechas"]];

  const d = data;
  const paid = d ? d.payments.cash + d.payments.transfer : 0;
  const cashPct = paid > 0 ? d!.payments.cash / paid : 0;

  return (
    <div className="ct">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="ct-head">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700 }}>Contabilidad</h1>
          <p style={{ fontSize: 13, color: "#888", marginTop: 2, display: tab !== "resumen" ? "none" : undefined }}>
            {desde === hasta ? dayLabel(desde, true) : `Del ${dayLabel(desde, true)} al ${dayLabel(hasta, true)}`}
            {loading && " · actualizando…"}
          </p>
          <button className="ct-backup" onClick={descargarCopia} disabled={bajando} title="Baja un Excel con artículos, clientes, proveedores, ventas, pedidos, caja y compras">
            {bajando ? "Preparando copia…" : "⬇ Descargar copia de mis datos"}
          </button>
          <EstadoCopia ultima={ultimaCopia} />
        </div>
        <div className="ct-chips" style={tab !== "resumen" ? { display: "none" } : undefined}>
          {presets.map(([p, l]) => <button key={p} className={`ct-chip ${preset === p ? "on" : ""}`} onClick={() => pick(p)}>{l}</button>)}
          {preset === "custom" && (
            <>
              <input type="date" className="ct-date" value={desde} max={hasta} onChange={(e) => e.target.value && setRange([e.target.value, hasta])} />
              <span style={{ color: "#999" }}>a</span>
              <input type="date" className="ct-date" value={hasta} min={desde} onChange={(e) => e.target.value && setRange([desde, e.target.value])} />
            </>
          )}
        </div>
      </div>

      <div className="ct-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "resumen"} className={tab === "resumen" ? "on" : ""} onClick={() => setTab("resumen")}>Resumen</button>
        <button role="tab" aria-selected={tab === "ventas"} className={tab === "ventas" ? "on" : ""} onClick={() => setTab("ventas")}>Todas las ventas</button>
        <button role="tab" aria-selected={tab === "perdidas"} className={tab === "perdidas" ? "on" : ""} onClick={() => setTab("perdidas")}>Pérdidas</button>
      </div>

      {tab === "perdidas" ? (
        <Perdidas onChange={() => load()} />
      ) : tab === "ventas" ? (
        <>
          <style dangerouslySetInnerHTML={{ __html: POS_CSS }} />
          <SalesList todas canVoid={false} refreshKey={ventasKey}
            onChange={() => { setVentasKey((k) => k + 1); load(); window.dispatchEvent(new Event("admin:refresh-badges")); }} />
        </>
      ) : (<>
      {err && <div className="ct-warn" style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#b91c1c" }}>{err}</div>}
      {!d && !err && <div className="ct-card ct-empty">Cargando…</div>}

      {d && (
        <>
          {/* ── Patrimonio total (pedido del cliente) ── */}
          <Patrimonio p={d.patrimonio} disponible={d.capital.cost_value} sinCosto={d.capital.no_cost_products} onSaved={load} />

          {/* ── Capital total: lo que vale hoy la mercadería en stock ── */}
          <div className="ct-cap">
            <div className="ct-cap-full">
              <div className="k">Capital total en mercadería · hoy</div>
              <div style={{ fontSize: 12, color: "rgba(255,255,255,.7)", marginTop: 3 }}>
                Todo el stock: {d.capital.units.toLocaleString("es-AR")} unidades en {d.capital.products} productos
              </div>
            </div>
            <div className="ct-cap-big ct-cap-full">
              <div className="ct-cap-tot main"><div className="k">A precio minorista</div><div className="v">{fmt(d.capital.retail_value)}</div><div className="s">Si se vende todo al público</div></div>
              <div className="ct-cap-tot"><div className="k">A precio mayorista</div><div className="v">{fmt(d.capital.wholesale_value)}</div><div className="s">Si se vende todo por mayor</div></div>
              <div className="ct-cap-tot"><div className="k">Al costo · Activos</div><div className="v">{fmt(d.capital.cost_value)}</div><div className="s">Lo que pagaste por el stock</div></div>
              <div className="ct-cap-tot"><div className="k">Ganancia posible</div><div className="v" style={{ color: "#6ee7b7" }}>{fmt(d.capital.retail_value - d.capital.cost_value - d.capital.no_cost_retail)}</div><div className="s">Minorista − costo</div></div>
            </div>
            {d.capital.no_wholesale_products > 0 && (
              <div className="ct-cap-warn ct-cap-full" style={{ color: "rgba(255,255,255,.7)" }}>
                {d.capital.no_wholesale_products} {d.capital.no_wholesale_products === 1 ? "producto no tiene" : "productos no tienen"} precio mayorista: en ese total se cuentan a precio minorista.
              </div>
            )}
            {d.capital.no_cost_products > 0 && (
              <div className="ct-cap-warn ct-cap-full">
                ⚠ {d.capital.no_cost_products} {d.capital.no_cost_products === 1 ? "producto con stock no tiene" : "productos con stock no tienen"} precio de costo ({d.capital.no_cost_units} unidades, {fmt(d.capital.no_cost_retail)} a precio de venta): están en los totales minorista y mayorista, pero no en «Al costo». Cargales el costo en Artículos.
              </div>
            )}
            <button className="ct-cap-btn ct-cap-full" onClick={() => setCapOpen(!capOpen)}>{capOpen ? "Ocultar detalle" : "Ver por categoría"}</button>
            {capOpen && (
              <div className="ct-cap-full" style={{ overflowX: "auto" }}>
                <table className="ct-cap-tbl">
                  <thead><tr><th>Categoría</th><th className="n">Unidades</th><th className="n">A minorista</th><th className="n">A mayorista</th><th className="n">Al costo</th></tr></thead>
                  <tbody>
                    {d.capital.byCategory.map((c) => (
                      <tr key={c.category}><td>{c.category}</td><td className="n">{c.units}</td><td className="n"><b>{fmt(c.retail_value)}</b></td><td className="n">{fmt(c.wholesale_value)}</td><td className="n">{fmt(c.cost_value)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="ct-kpis">
            {/* ACTIVOS (como el programa anterior) = precio de costo × stock de hoy */}
            <div className="ct-kpi act" title="Activos = precio de costo × stock de cada artículo">
              <div className="k">Activos</div>
              <div className="v">{fmt(d.capital.cost_value)}</div>
              <div className="s">{d.capital.no_cost_products > 0
                ? `Costo × stock · ${d.capital.no_cost_products} sin costo`
                : "Precio de costo × stock"}</div>
            </div>
            <div className="ct-kpi">
              <div className="k">Ventas · en el local</div>
              <div className="v">{fmt(d.sales.total)}</div>
              <div className="s">{d.sales.count} ventas · ticket {fmt(Math.round(d.sales.avg_ticket))}</div>
            </div>
            <div className="ct-kpi">
              <div className="k">CMV · costo de lo vendido</div>
              <div className="v">{fmt(d.cost)}</div>
              <div className="s">{d.sales.units} unidades</div>
            </div>
            <div className="ct-kpi hl">
              <div className="k">Resultado bruto</div>
              <div className="v">{fmt(d.gross_profit)}</div>
              <div className="s">Margen {pct(d.margin)}</div>
            </div>
            <div className="ct-kpi">
              <div className="k">Gastos y retiros</div>
              <div className="v" style={{ color: d.movements.expense > 0 ? "#b45309" : undefined }}>{fmt(d.movements.expense)}</div>
              <div className="s">{d.movements.income > 0 ? `Ingresos extra ${fmt(d.movements.income)}` : "Salidas de caja"}</div>
            </div>
            <div className="ct-kpi" style={{ cursor: "pointer" }} onClick={() => setTab("perdidas")} title="Ver las pérdidas">
              <div className="k">Pérdidas</div>
              <div className="v" style={{ color: (d.losses?.cost || 0) > 0 ? "#b42318" : undefined }}>{fmt(d.losses?.cost || 0)}</div>
              <div className="s">{d.losses?.units ? `${d.losses.units} u. rotas, devueltas o en mal estado` : "Rotos, devueltos, mal estado"}</div>
            </div>
            <div className="ct-kpi">
              <div className="k">Resultado</div>
              <div className="v" style={{ color: d.net >= 0 ? "#047857" : "#b42318" }}>{fmt(d.net)}</div>
              <div className="s">Ganancia − gastos − pérdidas</div>
            </div>
            <div className="ct-kpi">
              <div className="k">Ventas web</div>
              <div className="v">{fmt(d.web.total)}</div>
              <div className="s">{d.web.count} confirmadas{d.web.pending ? ` · ${d.web.pending} pendientes` : ""}</div>
            </div>
          </div>

          {d.missing_cost.units > 0 && (
            <div className="ct-warn">
              ⚠ {d.missing_cost.units} {d.missing_cost.units === 1 ? "unidad vendida no tiene" : "unidades vendidas no tienen"} precio de costo cargado ({fmt(d.missing_cost.sales)} en ventas).
              Esas ventas se cuentan como ganancia completa, así que la ganancia real es menor. Cargá el costo en Artículos.
            </div>
          )}

          <div className="ct-grid wide">
            <div className="ct-card">
              <h3>Ventas por día</h3>
              <p className="sub"><span className="ct-sw" style={{ background: "#0891b2" }} />Ganancia <span className="ct-sw" style={{ background: "#a5e3f0", marginLeft: 10 }} />Costo</p>
              {d.sales.total === 0 ? <div className="ct-empty">No hay ventas en este período.</div> : <DayChart data={d.byDay} />}
            </div>
            <div className="ct-card">
              <h3>Cómo te pagaron</h3>
              <p className="sub">Ventas del local</p>
              {paid === 0 ? <div className="ct-empty">Sin cobros.</div> : (
                <>
                  <div className="ct-split">
                    {d.payments.cash > 0 && <div style={{ flex: d.payments.cash, background: "#10b981" }} />}
                    {d.payments.transfer > 0 && <div style={{ flex: d.payments.transfer, background: "#6366f1" }} />}
                  </div>
                  <div className="ct-legend">
                    <span><span className="ct-sw" style={{ background: "#10b981" }} />Efectivo {pct(cashPct)} · <b>{fmt(d.payments.cash)}</b></span>
                    <span><span className="ct-sw" style={{ background: "#6366f1" }} />Transferencia {pct(1 - cashPct)} · <b>{fmt(d.payments.transfer)}</b></span>
                  </div>
                </>
              )}
              <div style={{ borderTop: "1px dashed #eaecf0", marginTop: 16, paddingTop: 12, fontSize: 13, display: "grid", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#667085" }}>Descuentos dados</span><b>{fmt(d.sales.discount)}</b></div>
                <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ color: "#667085" }}>Ventas anuladas</span><b>{d.sales.voided_count} · {fmt(d.sales.voided_total)}</b></div>
              </div>
              <h3 style={{ marginTop: 18 }}>Por vendedor</h3>
              {d.bySeller.length === 0 ? <div className="ct-empty">Sin ventas.</div> : (
                <table className="ct-tbl" style={{ marginTop: 6 }}>
                  <tbody>
                    {d.bySeller.map((s) => (
                      <tr key={s.seller}><td className="name">{s.seller}</td><td className="n">{s.count}</td><td className="n"><b>{fmt(s.total)}</b></td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="ct-grid two">
            <div className="ct-card">
              <h3>Productos más vendidos</h3>
              {d.topProducts.length === 0 ? <div className="ct-empty">Sin ventas.</div> : (
                <div className="ct-scroll">
                  <table className="ct-tbl">
                    <thead><tr><th>Producto</th><th className="n">Unid.</th><th className="n">Vendido</th><th className="n">Ganancia</th></tr></thead>
                    <tbody>
                      {d.topProducts.map((p, i) => (
                        <tr key={i}>
                          <td className="name">{p.name}</td><td className="n">{p.units}</td><td className="n">{fmt(p.total)}</td>
                          <td className="n" style={{ color: "#047857", fontWeight: 700 }}>{p.cost === null ? "—" : fmt(p.total - p.cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="ct-card">
              <h3>Por categoría</h3>
              {d.byCategory.length === 0 ? <div className="ct-empty">Sin ventas.</div> : (
                <div className="ct-scroll">
                  <table className="ct-tbl">
                    <thead><tr><th>Categoría</th><th className="n">Unid.</th><th className="n">Vendido</th><th className="n">Margen</th></tr></thead>
                    <tbody>
                      {d.byCategory.map((c) => (
                        <tr key={c.category}>
                          <td className="name">{c.category}</td><td className="n">{c.units}</td><td className="n">{fmt(c.total)}</td>
                          <td className="n">{c.total > 0 ? pct((c.total - c.cost) / c.total) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="ct-grid two">
            <div className="ct-card">
              <h3>Gastos, retiros e ingresos de caja</h3>
              {d.movements.list.length === 0 ? <div className="ct-empty">No hubo movimientos de caja.</div> : (
                <div className="ct-scroll">
                  <table className="ct-tbl">
                    <thead><tr><th>Fecha</th><th>Motivo</th><th>Medio</th><th className="n">Monto</th></tr></thead>
                    <tbody>
                      {d.movements.list.map((m) => (
                        <tr key={m.id}>
                          <td>{fmtDT(m.created_at)}</td><td className="name">{m.reason}</td><td>{m.method === "cash" ? "Efectivo" : "Transf."}</td>
                          <td className="n" style={{ fontWeight: 700, color: m.type === "income" ? "#047857" : "#b45309" }}>{m.type === "income" ? "+" : "−"} {fmt(m.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="ct-card">
              <h3>Cierres de caja</h3>
              {d.sessions.length === 0 ? <div className="ct-empty">No se cerró ninguna caja en este período.</div> : (
                <div className="ct-scroll">
                  <table className="ct-tbl">
                    <thead><tr><th>Cierre</th><th>Cerró</th><th className="n">Vendido</th><th className="n">Esperado</th><th className="n">Contado</th><th className="n">Diferencia</th></tr></thead>
                    <tbody>
                      {d.sessions.map((s) => (
                        <tr key={s.id} title={s.notes || undefined}>
                          <td>{fmtDT(s.closed_at)}</td><td>{s.closed_by || "—"}</td>
                          <td className="n">{fmt(s.sales_total)}</td><td className="n">{fmt(s.expected_cash)}</td><td className="n">{fmt(s.counted_cash)}</td>
                          <td className="n" style={{ fontWeight: 700, color: s.difference === 0 ? "#047857" : s.difference > 0 ? "#b45309" : "#b42318" }}>
                            {s.difference > 0 ? "+" : ""}{fmt(s.difference)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
      </>)}
    </div>
  );
}
