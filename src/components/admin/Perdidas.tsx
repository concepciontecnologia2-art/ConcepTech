"use client";
// ═══════════════════════════════════════════════════════════════════
// PÉRDIDAS DE MERCADERÍA (Contabilidad → Pérdidas, solo el dueño)
// Productos rotos, devueltos o en mal estado que no se van a vender:
// se descuentan del stock y se registran al precio de costo. Restan del Resultado de Contabilidad.
// Si se cargó por error, "Deshacer" devuelve el stock.
// ═══════════════════════════════════════════════════════════════════
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/components/admin/pos";

type Prod = { id: number; name: string; sku?: string | null; stock_quantity: number };
type Loss = {
  id: number; product_id: number | null; product_name: string; quantity: number; unit_cost: number | null;
  reason: string; notes: string | null; created_by: string | null; created_at: string; voided_at: string | null;
};
type Resp = {
  rows: Loss[]; ready: boolean;
  total: { count: number; units: number; cost: number; no_cost: number };
  byReason: { reason: string; count: number; units: number; cost: number }[];
};

const MOTIVOS: [string, string][] = [
  ["roto", "Roto"], ["devuelto", "Devuelto"], ["mal_estado", "En mal estado"], ["vencido", "Vencido"], ["otro", "Otro"],
];
const motivoLabel = (k: string) => MOTIVOS.find((m) => m[0] === k)?.[1] || k;
const fmt = (n: number) => "$ " + Math.round(n || 0).toLocaleString("es-AR");
const AR = "America/Argentina/Tucuman";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: AR, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const when = (iso: string) => new Date(iso).toLocaleString("es-AR", { timeZone: AR, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const PRESETS: [string, string, number][] = [["hoy", "Hoy", 0], ["7", "7 días", 6], ["30", "30 días", 29], ["anio", "Este año", -1]];
const rango = (k: string): [string, string] => {
  const hoy = dayKey(new Date());
  const p = PRESETS.find((x) => x[0] === k);
  if (!p || p[2] === -1) return [`${hoy.slice(0, 4)}-01-01`, hoy];
  return [dayKey(new Date(Date.now() - p[2] * 864e5)), hoy];
};

export default function Perdidas({ onChange }: { onChange?: () => void }) {
  // ── Cargar una pérdida ──
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Prod[]>([]);
  const [prod, setProd] = useState<Prod | null>(null);
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const reqN = useRef(0);

  useEffect(() => {
    if (prod || q.trim().length < 2) { setRes([]); return; }
    const my = ++reqN.current;
    const t = setTimeout(() => {
      api(`/api/pos/products?q=${encodeURIComponent(q.trim())}`)
        .then((r: Prod[]) => { if (my === reqN.current) setRes(r.slice(0, 8)); })
        .catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [q, prod]);

  // ── Listado del período ──
  const [preset, setPreset] = useState("30");
  const [[desde, hasta], setRango] = useState<[string, string]>(() => rango("30"));
  const [data, setData] = useState<Resp | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const load = useCallback(() => {
    api(`/api/perdidas?desde=${desde}&hasta=${hasta}`).then((d) => { setData(d); setLoadErr(""); }).catch((e) => setLoadErr(e.message));
  }, [desde, hasta]);
  useEffect(() => { load(); }, [load]);

  const n = Number(qty);
  const qtyOk = Number.isInteger(n) && n >= 1 && (!prod || n <= prod.stock_quantity);
  const canSave = !!prod && qtyOk && !!reason && !busy;

  const save = async () => {
    if (!canSave || !prod) return;
    setBusy(true); setErr(""); setOk("");
    try {
      const r = await api("/api/perdidas", { method: "POST", body: JSON.stringify({ product_id: prod.id, quantity: n, reason, notes }) });
      setOk(`Listo: ${n} × ${r.product} (${motivoLabel(reason).toLowerCase()}). Quedan ${r.stock} en stock.`);
      setProd(null); setQ(""); setQty("1"); setReason(""); setNotes("");
      load(); onChange?.();
    } catch (e: any) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const undo = async (l: Loss) => {
    if (!confirm(`¿Deshacer la pérdida de ${l.quantity} × ${l.product_name}? Vuelve al stock.`)) return;
    try { await api(`/api/perdidas/${l.id}`, { method: "DELETE" }); load(); onChange?.(); }
    catch (e: any) { alert(e.message); }
  };

  return (
    <div className="pd">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {data && !data.ready && (
        <div className="pd-warn">Para usar Pérdidas hay que correr una vez el <b>SQL 19</b> (sql/19_perdidas.sql) en la base de datos.</div>
      )}

      <div className="pd-card">
        <h3>Cargar una pérdida</h3>
        <p className="pd-sub">Un producto roto, devuelto o en mal estado que no se va a vender: se descuenta del stock y se cuenta como pérdida al precio de costo.</p>

        <label className="pd-l">ARTÍCULO</label>
        {prod ? (
          <div className="pd-chosen">
            <div><b>{prod.name}</b><small>Stock: {prod.stock_quantity}</small></div>
            <button onClick={() => { setProd(null); setQ(""); }}>Cambiar</button>
          </div>
        ) : (
          <div className="pd-search">
            <input value={q} onChange={(e) => { setQ(e.target.value); setOk(""); }} placeholder="Buscá el artículo por nombre o código…" />
            {res.length > 0 && (
              <div className="pd-res">
                {res.map((p) => (
                  <button key={p.id} onClick={() => { setProd(p); setRes([]); setQty("1"); }} disabled={p.stock_quantity <= 0}>
                    <span>{p.name}</span><small>{p.stock_quantity > 0 ? `Stock ${p.stock_quantity}` : "Sin stock"}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="pd-row">
          <div>
            <label className="pd-l">CANTIDAD</label>
            <input className="pd-qty" value={qty} inputMode="numeric" onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <label className="pd-l">MOTIVO</label>
            <div className="pd-chips">
              {MOTIVOS.map(([k, l]) => (
                <button key={k} className={reason === k ? "on" : ""} onClick={() => setReason(k)}>{l}</button>
              ))}
            </div>
          </div>
        </div>
        {prod && n > prod.stock_quantity && <p className="pd-err">Solo hay {prod.stock_quantity} en stock.</p>}

        <label className="pd-l">NOTA (opcional)</label>
        <input className="pd-in" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300}
          placeholder="Ej: se cayó en el mostrador / el cliente lo devolvió fallado" />

        {err && <p className="pd-err">{err}</p>}
        {ok && <p className="pd-ok">✓ {ok}</p>}
        <button className="pd-save" onClick={save} disabled={!canSave}>{busy ? "Guardando…" : "Registrar pérdida"}</button>
      </div>

      <div className="pd-card">
        <div className="pd-head">
          <h3>Pérdidas registradas</h3>
          <div className="pd-range">
            {PRESETS.map(([k, l]) => (
              <button key={k} className={preset === k ? "on" : ""} onClick={() => { setPreset(k); setRango(rango(k)); }}>{l}</button>
            ))}
            <span className="pd-dates">
              <input type="date" value={desde} max={hasta} onChange={(e) => { if (e.target.value) { setPreset(""); setRango([e.target.value, hasta]); } }} />
              <span>a</span>
              <input type="date" value={hasta} min={desde} onChange={(e) => { if (e.target.value) { setPreset(""); setRango([desde, e.target.value]); } }} />
            </span>
          </div>
        </div>
        {loadErr && <p className="pd-err">{loadErr}</p>}
        {data && (
          <>
            <div className="pd-kpis">
              <div><span>Total perdido (al costo)</span><b className="red">{fmt(data.total.cost)}</b></div>
              <div><span>Unidades</span><b>{data.total.units}</b></div>
              {data.byReason.map((r) => (
                <div key={r.reason}><span>{motivoLabel(r.reason)}</span><b>{fmt(r.cost)}</b><small>{r.units} u.</small></div>
              ))}
            </div>
            {data.total.no_cost > 0 && <p className="pd-note">⚠ {data.total.no_cost} {data.total.no_cost === 1 ? "pérdida es de un artículo" : "pérdidas son de artículos"} sin precio de costo: cuentan $ 0.</p>}
            {data.rows.length === 0 ? <p className="pd-empty">No hay pérdidas en esas fechas.</p> : (
              <div className="pd-list">
                {data.rows.map((l) => (
                  <div key={l.id} className={`pd-item${l.voided_at ? " off" : ""}`}>
                    <div className="pd-main">
                      <b>{l.quantity} × {l.product_name}</b>
                      <small>
                        {when(l.created_at)} · <span className={`pd-tag ${l.reason}`}>{motivoLabel(l.reason)}</span>
                        {l.notes ? ` · ${l.notes}` : ""}{l.created_by ? ` · ${l.created_by}` : ""}
                        {l.voided_at ? " · DESHECHA (volvió al stock)" : ""}
                      </small>
                    </div>
                    <b className="pd-cost">{l.unit_cost ? fmt(l.unit_cost * l.quantity) : "sin costo"}</b>
                    {!l.voided_at ? <button onClick={() => undo(l)} title="Se cargó por error: vuelve al stock">Deshacer</button> : <span />}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const CSS = `
.pd{display:grid;gap:14px}
.pd-card{background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:18px 20px}
.pd-card h3{font-size:16px;font-weight:700}
.pd-sub{font-size:13px;color:#667085;margin:3px 0 12px}
.pd-l{display:block;font-size:11px;font-weight:700;color:#667085;letter-spacing:.04em;margin:10px 0 5px}
.pd-search{position:relative}
.pd-search input,.pd-in,.pd-qty{width:100%;padding:10px 12px;border:1px solid #d0d5dd;border-radius:10px;font-size:14px;font-family:inherit;box-sizing:border-box}
.pd-qty{width:90px;text-align:center}
.pd-res{position:absolute;left:0;right:0;top:calc(100% + 4px);background:#fff;border:1px solid #e5e7eb;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.1);z-index:5;overflow:hidden}
.pd-res button{display:flex;justify-content:space-between;gap:10px;width:100%;padding:9px 12px;border:0;border-bottom:1px solid #f1f5f9;background:#fff;text-align:left;font-family:inherit;font-size:13.5px;cursor:pointer}
.pd-res button:hover{background:#f8fafc}.pd-res button:disabled{opacity:.5;cursor:default}
.pd-res small{color:#667085;white-space:nowrap}
.pd-chosen{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border:1px solid #bfdbfe;background:#eff6ff;border-radius:10px}
.pd-chosen small{display:block;font-size:12px;color:#475467}
.pd-chosen button{padding:6px 10px;border-radius:8px;border:1px solid #bfdbfe;background:#fff;font-family:inherit;font-size:12.5px;cursor:pointer}
.pd-row{display:flex;gap:14px;flex-wrap:wrap}
.pd-chips{display:flex;gap:6px;flex-wrap:wrap}
.pd-chips button,.pd-range button{padding:8px 12px;border-radius:999px;border:1px solid #d0d5dd;background:#fff;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;color:#344054}
.pd-chips button.on{background:#b42318;border-color:#b42318;color:#fff}
.pd-range button.on{background:#0f4c8a;border-color:#0f4c8a;color:#fff}
.pd-save{margin-top:14px;padding:11px 18px;border-radius:10px;border:0;background:#b42318;color:#fff;font-weight:700;font-size:14px;font-family:inherit;cursor:pointer}
.pd-save:disabled{opacity:.45;cursor:default}
.pd-err{color:#b42318;font-size:12.5px;margin-top:6px}
.pd-ok{color:#047857;font-size:13px;margin-top:8px}
.pd-warn{padding:12px 14px;border-radius:12px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;font-size:13.5px}
.pd-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.pd-range{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pd-dates{display:inline-flex;gap:6px;align-items:center;font-size:12px;color:#667085}
.pd-dates input{padding:6px 8px;border:1px solid #d0d5dd;border-radius:8px;font-family:inherit;font-size:13px}
.pd-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-bottom:10px}
.pd-kpis>div{padding:10px 12px;border:1px solid #eef0f2;border-radius:12px;background:#fafbfc}
.pd-kpis span{display:block;font-size:11px;font-weight:700;color:#667085;text-transform:uppercase;letter-spacing:.03em}
.pd-kpis b{font-size:18px}.pd-kpis b.red{color:#b42318}
.pd-kpis small{display:block;font-size:11.5px;color:#667085}
.pd-note{font-size:12.5px;color:#92400e;margin-bottom:8px}
.pd-empty{font-size:13px;color:#98a2b3}
.pd-list{border:1px solid #eef0f2;border-radius:12px;overflow:hidden}
.pd-item{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:10px;align-items:center;padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13.5px}
.pd-item:last-child{border-bottom:0}
.pd-item.off{opacity:.5}.pd-item.off b{text-decoration:line-through}
.pd-main small{display:block;font-size:12px;color:#667085;margin-top:2px}
.pd-tag{font-weight:700;color:#b42318}
.pd-cost{white-space:nowrap}
.pd-item button{padding:5px 10px;border-radius:8px;border:1px solid #d0d5dd;background:#fff;font-family:inherit;font-size:12px;cursor:pointer}
@media(max-width:640px){.pd-card{padding:14px}.pd-item{grid-template-columns:minmax(0,1fr) auto}.pd-item button{grid-column:1 / -1;justify-self:start}}
`;
