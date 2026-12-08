"use client";
// ═══════════════════════════════════════════════════════════════════
// CONFIGURACIÓN (solo el dueño) — vale para todas las compus y celulares
// • Impresora y ticket · Ventas · Stock y pedidos · Apariencia
// ═══════════════════════════════════════════════════════════════════
import { useEffect, useMemo, useState } from "react";
import { useConfig } from "@/components/admin/useConfig";
import { CONFIG_DEFAULTS, type Config } from "@/lib/config";

type Tab = "ticket" | "ventas" | "stock" | "apariencia";
const TABS: { id: Tab; label: string; desc: string }[] = [
  { id: "ticket", label: "Impresora y ticket", desc: "Ancho del papel, letra, copias y datos que salen impresos" },
  { id: "ventas", label: "Ventas", desc: "Cómo arranca la pantalla de Ventas" },
  { id: "stock", label: "Stock y pedidos", desc: "Cuándo un artículo está bajo y cuánto se pide" },
  { id: "apariencia", label: "Apariencia", desc: "Tamaño de letra y listados" },
];

export default function ConfiguracionPage() {
  const { config, loaded, setConfig } = useConfig();
  const [f, setF] = useState<Config>(config);
  const [tab, setTab] = useState<Tab>("ticket");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});

  // Cuando llega la configuración guardada, se carga en el formulario (si no se tocó nada)
  const [touched, setTouched] = useState(false);
  useEffect(() => { if (!touched) setF(config); }, [config, touched]);

  const dirty = useMemo(() => JSON.stringify(f) !== JSON.stringify(config), [f, config]);
  const set = <K extends keyof Config>(k: K, v: Config[K]) => { setTouched(true); setF((x) => ({ ...x, [k]: v })); setMsg(null); };

  // Avisar si se va de la página sin guardar
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const save = async () => {
    if (f.stock_low_max < f.stock_reorder_at) {
      setErrs({ stock_low_max: "Tiene que ser igual o mayor que el número para pedir" }); setTab("stock");
      setMsg({ ok: false, text: "Revisá Stock y pedidos" }); return;
    }
    setBusy(true); setMsg(null); setErrs({});
    try {
      const r = await fetch("/api/config", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { if (d.errors) setErrs(d.errors); throw new Error(d.error || "No se pudo guardar"); }
      setConfig(d); setF(d); setTouched(false);
      setMsg({ ok: true, text: "Cambios guardados ✓ Ya se aplican en todas las compus y celulares." });
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };
  useEffect(() => { if (msg?.ok) { const t = setTimeout(() => setMsg(null), 5000); return () => clearTimeout(t); } }, [msg]);
  const discard = () => { setF(config); setTouched(false); setErrs({}); setMsg(null); };

  const printTest = () => {
    if (dirty) { setMsg({ ok: false, text: "Guardá los cambios antes de imprimir la prueba, así sale con lo nuevo." }); return; }
    const touch = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (touch) { window.open(`/ticket/prueba?formato=${config.print_format}`, "_blank"); return; }
    document.getElementById("ticket-frame")?.remove();
    const fr = document.createElement("iframe");
    fr.id = "ticket-frame"; fr.title = "Ticket de prueba";
    fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    fr.src = `/ticket/prueba?imprimir=1&formato=${config.print_format}`;
    document.body.appendChild(fr);
  };

  return (
    <div className="cf">
      <style>{CSS}</style>
      <div className="cf-head">
        <div>
          <h1>Configuración</h1>
          <p className="cf-sub">Los cambios valen para todo el negocio: todas las compus y celulares.</p>
        </div>
      </div>

      <div className="cf-layout">
        <nav className="cf-nav">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              <b>{t.label}</b><small>{t.desc}</small>
            </button>
          ))}
        </nav>

        <section className="cf-body">
          {!loaded && <p className="cf-hint">Cargando…</p>}

          {tab === "ticket" && (
            <div className="cf-ticket">
              <div className="cf-card">
                <h2>Impresora</h2>
                <p className="cf-hint">La impresora se elige en la ventana de impresión de Chrome (se hace una vez y queda). Acá se ajusta cómo sale el ticket.</p>
                <Field label="Qué imprime el botón Imprimir" hint="El otro formato igual se puede imprimir desde «Ventas de hoy», abriendo la venta.">
                  <Seg value={f.print_format} onChange={(v) => set("print_format", v)}
                       options={[["ticket", "Ticket (impresora de rollo)"], ["a4", "Hoja A4 (estilo factura)"]]} />
                </Field>
                <Field label="Ancho del papel" hint="Medí el rollo: el común de comercio es de 80 mm; el angosto, de 58 mm.">
                  <Seg value={f.ticket_width_mm} onChange={(v) => set("ticket_width_mm", v)}
                       options={[[80, "80 mm (común)"], [58, "58 mm (angosto)"]]} />
                </Field>
                <Field label="Tamaño de letra del ticket">
                  <Seg value={f.ticket_font} onChange={(v) => set("ticket_font", v)}
                       options={[["chica", "Chica"], ["normal", "Normal"], ["grande", "Grande"]]} />
                </Field>
                <Field label="Letra del ticket" hint="Normal es como el programa anterior. Si en la impresora sale muy clarita, probá Negrita.">
                  <Seg value={f.ticket_bold ? "b" : "n"} onChange={(v) => set("ticket_bold", v === "b")}
                       options={[["n", "Normal"], ["b", "Negrita"]]} />
                </Field>
                <Field label="Copias por venta" hint="Con 2 o más sale «ORIGINAL» y «COPIA».">
                  <Seg value={f.ticket_copies} onChange={(v) => set("ticket_copies", v)}
                       options={[[1, "1"], [2, "2"], [3, "3"]]} />
                </Field>
                <div className="cf-test">
                  <button className="cf-btn" onClick={printTest}>🖨 Imprimir {f.print_format === "a4" ? "hoja" : "ticket"} de prueba</button>
                  <span className="cf-hint">Sirve para ver si sale completo y derecho. Si sale cortado a los costados, probá 58 mm.</span>
                </div>
              </div>

              <div className="cf-card">
                <h2>Datos del ticket</h2>
                <Field label="Nombre del negocio" err={errs.business_name}>
                  <input className="cf-in" value={f.business_name} maxLength={60} onChange={(e) => set("business_name", e.target.value)} />
                </Field>
                <div className="cf-two">
                  <Field label="Dirección"><input className="cf-in" value={f.ticket_address} maxLength={120} onChange={(e) => set("ticket_address", e.target.value)} /></Field>
                  <Field label="Teléfono"><input className="cf-in" value={f.ticket_phone} maxLength={40} onChange={(e) => set("ticket_phone", e.target.value)} /></Field>
                </div>
                <Field label="CUIT (opcional)"><input className="cf-in" value={f.ticket_cuit} maxLength={30} placeholder="Ej: 20-12345678-9" onChange={(e) => set("ticket_cuit", e.target.value)} /></Field>
                <p className="cf-hint" style={{ marginTop: 12 }}>Solo para la hoja A4 (opcionales):</p>
                <div className="cf-two">
                  <Field label="Condición frente al IVA"><input className="cf-in" value={f.ticket_iva} maxLength={60} placeholder="Ej: Responsable Monotributo" onChange={(e) => set("ticket_iva", e.target.value)} /></Field>
                  <Field label="Ingresos Brutos"><input className="cf-in" value={f.ticket_iibb} maxLength={40} onChange={(e) => set("ticket_iibb", e.target.value)} /></Field>
                </div>
                <Field label="Inicio de actividades"><input className="cf-in" value={f.ticket_inicio} maxLength={20} placeholder="Ej: 01/03/2020" onChange={(e) => set("ticket_inicio", e.target.value)} /></Field>
                <Field label="Texto arriba (opcional)" hint="Ej: horarios, Instagram, «Envíos a domicilio».">
                  <textarea className="cf-in" rows={2} value={f.ticket_header} maxLength={300} onChange={(e) => set("ticket_header", e.target.value)} />
                </Field>
                <Field label="Texto al pie">
                  <textarea className="cf-in" rows={2} value={f.ticket_footer} maxLength={300} onChange={(e) => set("ticket_footer", e.target.value)} />
                </Field>
              </div>

              <div className="cf-preview">
                <div className="cf-hint" style={{ marginBottom: 6 }}>Vista previa · {f.print_format === "a4" ? "hoja A4" : `ticket ${f.ticket_width_mm} mm`}</div>
                {f.print_format === "a4" ? <A4Preview f={f} /> : <TicketPreview f={f} />}
                <div style={{ textAlign: "center", marginTop: 10 }}>
                  <button className="cf-btn" onClick={() => {
                    if (dirty) { setMsg({ ok: false, text: "Guardá los cambios para verlo en grande con lo nuevo." }); return; }
                    window.open(`/ticket/prueba?formato=${f.print_format}`, "_blank");
                  }}>🔍 Ver en grande</button>
                </div>
              </div>
            </div>
          )}

          {tab === "ventas" && (
            <div className="cf-card">
              <h2>Ventas</h2>
              <p className="cf-hint">Cómo queda la pantalla de Ventas al empezar cada venta. Se puede cambiar en el momento igual.</p>
              <Field label="Lista de precios">
                <Seg value={f.pos_price_list} onChange={(v) => set("pos_price_list", v)} options={[["wholesale", "Mayorista"], ["retail", "Minorista"]]} />
              </Field>
              <Field label="Forma de pago">
                <Seg value={f.pos_payment} onChange={(v) => set("pos_payment", v)} options={[["cash", "Efectivo"], ["transfer", "Transferencia"]]} />
              </Field>
              {/* El ticket se imprime siempre al cobrar (un solo botón en Ventas) */}
              <Toggle label="Pedir confirmación antes de cobrar" hint="La ventana «¿Cobrar $…?» antes de registrar la venta."
                      value={f.pos_confirm} onChange={(v) => set("pos_confirm", v)} />
              <Field label="WhatsApp en la compu"
                     hint="«Aplicación» abre el WhatsApp instalado en la compu (tiene que estar instalado y con sesión iniciada). La primera vez Chrome pregunta «¿Abrir WhatsApp?»: tildá «Permitir siempre». En el celular siempre abre la app.">
                <Seg value={f.wa_mode} onChange={(v) => set("wa_mode", v)} options={[["app", "Aplicación instalada"], ["web", "WhatsApp Web"]]} />
              </Field>
            </div>
          )}

          {tab === "stock" && (
            <div className="cf-card">
              <h2>Stock y pedidos</h2>
              <Field label="Pedir al proveedor cuando quedan" err={errs.stock_reorder_at}
                     hint="Con esta cantidad o menos, el artículo aparece en «Pedidos a proveedores» y en Saphirus.">
                <Num value={f.stock_reorder_at} min={0} max={100} suffix="unidades o menos" onChange={(v) => set("stock_reorder_at", v)} />
              </Field>
              <Field label="«Stock bajo» es de 1 hasta" err={errs.stock_low_max}
                     hint="Para el filtro «Stock bajo» y el color naranja en los listados.">
                <Num value={f.stock_low_max} min={1} max={100} suffix="unidades" onChange={(v) => set("stock_low_max", v)} />
              </Field>
              <Field label="Cantidad que se pide por defecto" err={errs.order_qty}
                     hint="En «Pedidos a proveedores» y en Saphirus (Textil, Aerosol y Varilla siguen de a 12 por el bulto).">
                <Num value={f.order_qty} min={1} max={999} suffix="unidades" onChange={(v) => set("order_qty", v)} />
              </Field>
            </div>
          )}

          {tab === "apariencia" && (
            <div className="cf-card">
              <h2>Apariencia</h2>
              <Field label="Tamaño de letra del sistema" hint="Agranda todas las pantallas (la barra de arriba queda igual).">
                <Seg value={f.ui_font} onChange={(v) => set("ui_font", v)} options={[[100, "Normal"], [110, "Grande"], [120, "Muy grande"]]} />
              </Field>
              <Toggle label="Renglones alternados en los listados" hint="Blanco y celeste, para no confundirse de renglón."
                      value={f.ui_zebra} onChange={(v) => set("ui_zebra", v)} />
            </div>
          )}

          <button className="cf-reset" onClick={() => { setTouched(true); setF({ ...CONFIG_DEFAULTS, ...pick(f, tab) }); setMsg(null); }}>
            Volver a los valores de fábrica de esta pestaña
          </button>
        </section>
      </div>

      {(dirty || msg) && (
        <div className="cf-bar">
          {msg && <span className={msg.ok ? "ok" : "bad"}>{msg.text}</span>}
          {dirty && <span className="pend">Hay cambios sin guardar</span>}
          <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
            {dirty && <button className="cf-btn" onClick={discard} disabled={busy}>Descartar</button>}
            {dirty && <button className="cf-btn pri" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar cambios"}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

// "Valores de fábrica" solo para la pestaña abierta: conserva lo de las otras pestañas
const TAB_KEYS: Record<Tab, (keyof Config)[]> = {
  ticket: ["print_format", "ticket_width_mm", "ticket_font", "ticket_bold", "ticket_copies", "business_name", "ticket_address", "ticket_phone", "ticket_cuit", "ticket_iva", "ticket_iibb", "ticket_inicio", "ticket_header", "ticket_footer"],
  ventas: ["pos_price_list", "pos_payment", "pos_print", "pos_confirm", "wa_mode"],
  stock: ["stock_reorder_at", "stock_low_max", "order_qty"],
  apariencia: ["ui_font", "ui_zebra"],
};
function pick(f: Config, tab: Tab): Partial<Config> {
  const out: Partial<Config> = {};
  for (const t of Object.keys(TAB_KEYS) as Tab[]) if (t !== tab) for (const k of TAB_KEYS[t]) (out as any)[k] = f[k];
  return out;
}

// ─── Piezas del formulario ───────────────────────────────────────────
function Field({ label, hint, err, children }: { label: string; hint?: string; err?: string; children: React.ReactNode }) {
  return (
    <div className="cf-field">
      <label>{label}</label>
      {children}
      {err ? <small className="bad">{err}</small> : hint ? <small>{hint}</small> : null}
    </div>
  );
}
function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="cf-seg">
      {options.map(([v, l]) => <button key={String(v)} type="button" className={value === v ? "on" : ""} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}
function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className="cf-toggle" aria-pressed={value} onClick={() => onChange(!value)}>
      <span className={`sw${value ? " on" : ""}`}><i /></span>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    </button>
  );
}
function Num({ value, min, max, suffix, onChange }: { value: number; min: number; max: number; suffix: string; onChange: (v: number) => void }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt(String(value)), [value]);
  const commit = (t: string) => {
    const n = Math.trunc(Number(t));
    if (Number.isFinite(n) && t.trim() !== "") onChange(Math.min(max, Math.max(min, n)));
    else setTxt(String(value));
  };
  return (
    <div className="cf-num">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Menos">−</button>
      <input inputMode="numeric" value={txt} onChange={(e) => { const t = e.target.value.replace(/\D/g, ""); setTxt(t); if (t) commit(t); }} onBlur={(e) => commit(e.target.value)} />
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Más">+</button>
      <span>{suffix}</span>
    </div>
  );
}

// Vista previa de la hoja A4 (achicada; la hoja real se ve en "Imprimir ticket de prueba")
function A4Preview({ f }: { f: Config }) {
  const W = 794, scale = 0.36;   // 210 mm ≈ 794 px
  const cell = { border: "1px solid #000" } as const;
  return (
    <div style={{ width: W * scale, height: 1123 * scale, overflow: "hidden", margin: "0 auto", background: "#fff", boxShadow: "0 6px 20px rgba(15,58,107,.15)", borderRadius: 2 }}>
      <div style={{ width: W, transform: `scale(${scale})`, transformOrigin: "top left", padding: 45, fontFamily: "Arial, Helvetica, sans-serif", fontSize: 14, color: "#000", lineHeight: 1.35 }}>
        {f.ticket_copies > 1 && <div style={{ ...cell, borderBottom: 0, textAlign: "center", fontWeight: 700, letterSpacing: ".1em", padding: 3 }}>ORIGINAL</div>}
        <div style={{ ...cell, display: "grid", gridTemplateColumns: "1fr 84px 1fr" }}>
          <div style={{ padding: "12px 14px" }}>
            <div style={{ fontSize: 20, fontWeight: 800, textTransform: "uppercase", marginBottom: 8 }}>{f.business_name}</div>
            {f.ticket_address && <div><b>Domicilio comercial:</b> {f.ticket_address}</div>}
            {f.ticket_phone && <div><b>Teléfono:</b> {f.ticket_phone}</div>}
            {f.ticket_iva && <div><b>Condición frente al IVA:</b> {f.ticket_iva}</div>}
          </div>
          <div style={{ borderLeft: "1px solid #000", borderRight: "1px solid #000", textAlign: "center", paddingTop: 8 }}>
            <div style={{ fontSize: 40, fontWeight: 800, border: "2px solid #000", width: 52, margin: "0 auto 4px", lineHeight: 1.15 }}>X</div>
            <div style={{ fontSize: 9, fontWeight: 700 }}>NO VÁLIDO<br />COMO FACTURA</div>
          </div>
          <div style={{ padding: "12px 14px" }}>
            <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 8 }}>COMPROBANTE DE VENTA</div>
            <div><b>Punto de venta:</b> 0001 &nbsp; <b>Comp. N°:</b> 00000123</div>
            <div><b>Fecha de emisión:</b> 30/11/2026 12:00</div>
            {f.ticket_cuit && <div><b>CUIT:</b> {f.ticket_cuit}</div>}
            {f.ticket_iibb && <div><b>Ingresos Brutos:</b> {f.ticket_iibb}</div>}
            {f.ticket_inicio && <div><b>Inicio de actividades:</b> {f.ticket_inicio}</div>}
          </div>
        </div>
        <div style={{ ...cell, borderTop: 0, padding: "10px 14px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 20px" }}>
          <div><b>Apellido y nombre:</b> Consumidor final</div><div><b>CUIT / DNI:</b> —</div>
          <div><b>Condición frente al IVA:</b> Consumidor final</div><div><b>Condición de venta:</b> Efectivo</div>
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12 }}>
          <thead><tr>{["Código", "Producto / Servicio", "Cant.", "Precio unit.", "Subtotal"].map((h, i) => (
            <th key={h} style={{ background: "#e5e7eb", border: "1px solid #000", padding: "5px 8px", textAlign: i >= 2 ? "right" : "left", fontSize: 13 }}>{h}</th>))}</tr></thead>
          <tbody>
            {[["CR20", "Cargador rápido 20W USB-C", 1, "$ 9.000", "$ 9.000"], ["FS54", "Funda silicona Samsung A54", 2, "$ 3.500", "$ 7.000"]].map((r) => (
              <tr key={String(r[0])}>{r.map((c, i) => <td key={i} style={{ borderBottom: "1px solid #bbb", padding: "5px 8px", textAlign: i >= 2 ? "right" : "left" }}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 260px", gap: 20, marginTop: 14 }}>
          <div style={{ fontSize: 13, whiteSpace: "pre-line" }}>{f.ticket_footer}</div>
          <div style={{ ...cell, padding: "8px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal:</span><b>$ 16.000</b></div>
            <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #000", marginTop: 4, paddingTop: 6, fontSize: 18 }}><span>Importe total:</span><b>$ 16.000</b></div>
          </div>
        </div>
        <div style={{ marginTop: 22, textAlign: "center", fontWeight: 800, borderTop: "1px solid #000", paddingTop: 8 }}>DOCUMENTO NO VÁLIDO COMO FACTURA</div>
      </div>
    </div>
  );
}

// Vista previa del ticket (aproximada, en pantalla): mismo formato que el ticket real
function TicketPreview({ f }: { f: Config }) {
  const fs = { chica: 10, normal: 11, grande: 13 }[f.ticket_font];
  const w = f.ticket_width_mm === 58 ? 200 : 270;
  const fw = f.ticket_bold ? 700 : 400;
  const kv = (a: string, b: string) => <div style={{ display: "grid", gridTemplateColumns: "46% 1fr", gap: 4 }}><span>{a}</span><span>{b}</span></div>;
  const row = (a: string, b: string, style: React.CSSProperties = {}) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 6, ...style }}><span>{a}</span><span style={{ whiteSpace: "nowrap" }}>{b}</span></div>
  );
  const item = (q: number, n: string, pu: string, t: string) => (
    <div style={{ marginTop: 3 }}>
      <div style={{ display: "grid", gridTemplateColumns: "4.5ch 1fr", gap: 4 }}><span>{q}</span><span>{n}</span></div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}><span>{pu}</span><span style={{ minWidth: "9ch", textAlign: "right" }}>{t}</span></div>
    </div>
  );
  const gap = <div style={{ height: 8 }} />;
  return (
    <div className="cf-paper" style={{ width: w, fontSize: fs, fontWeight: fw, fontFamily: "Tahoma, Verdana, sans-serif", lineHeight: 1.25 }}>
      <div style={{ fontWeight: 700, fontSize: fs + 3, textTransform: "uppercase", wordBreak: "break-word" }}>{f.business_name || "—"}</div>
      {f.ticket_header && <div style={{ whiteSpace: "pre-line" }}>{f.ticket_header}</div>}
      {f.ticket_address && <div>{f.ticket_address}</div>}
      {f.ticket_phone && <div>{f.ticket_phone}</div>}
      {f.ticket_cuit && <div>CUIT: {f.ticket_cuit}</div>}
      {gap}
      {f.ticket_copies > 1 && <div style={{ fontWeight: 700 }}>ORIGINAL</div>}
      {kv("REMITO X", "Nº 000123")}
      {kv("Forma de Pago", "CONTADO")}
      {kv("30/11/2026", "12:00:00")}
      {gap}
      <div>Cliente</div>
      <div>CONSUMIDOR FINAL</div>
      {gap}
      {row("Cant.  Detalle", "Precio     Total")}
      {item(1, "CARGADOR RAPIDO 20W USB-C", "$ 9.000", "$ 9.000")}
      {item(2, "FUNDA SILICONA SAMSUNG A54", "$ 3.500", "$ 7.000")}
      <div style={{ margin: "6px 0 0 30%" }}>
        {row("Subtotal", "$ 16.000")}
        {row("Descuento", "$ 0")}
        {row("Total", "$ 16.000", { fontWeight: 700, fontSize: fs + 4 })}
      </div>
      {gap}
      <div style={{ whiteSpace: "pre-line" }}>{f.ticket_footer}</div>
      <div style={{ fontSize: fs - 1 }}>No válido como factura</div>
      {f.ticket_copies > 1 && <div className="cf-hint" style={{ textAlign: "center", marginTop: 8, fontFamily: "inherit" }}>+ {f.ticket_copies - 1} {f.ticket_copies === 2 ? "copia" : "copias"}</div>}
    </div>
  );
}

const CSS = `
.cf{max-width:1180px;margin:0 auto;padding:4px 0 90px;color:#1a1a1a}
.cf h1{font-size:24px;font-weight:800}.cf-sub{font-size:13px;color:#667085;margin-top:3px}
.cf-head{margin-bottom:14px}
.cf-layout{display:grid;gap:14px;grid-template-columns:1fr}
@media(min-width:900px){.cf-layout{grid-template-columns:250px minmax(0,1fr)}}
.cf-nav{display:flex;gap:6px;overflow-x:auto}
@media(min-width:900px){.cf-nav{flex-direction:column;position:sticky;top:calc(var(--adm-top-h,0px) + 12px);align-self:start}}
.cf-nav button{text-align:left;background:#fff;border:1px solid #dbe4ef;border-radius:12px;padding:10px 12px;cursor:pointer;font-family:inherit;display:grid;gap:2px;min-width:170px}
.cf-nav button b{font-size:14px;color:#1f2937}.cf-nav button small{font-size:11.5px;color:#667085;line-height:1.3}
.cf-nav button.on{border-color:#1c5799;background:#e8f1fb;box-shadow:inset 3px 0 0 #1c5799}
.cf-body{min-width:0}
.cf-card{background:#fff;border:1px solid #dbe4ef;border-radius:14px;padding:16px 18px;margin-bottom:12px}
.cf-card h2{font-size:16px;font-weight:800;margin-bottom:4px}
.cf-hint{font-size:12.5px;color:#667085}
.cf-field{display:grid;gap:5px;margin-top:14px}
.cf-field label{font-size:12px;font-weight:800;color:#344054;text-transform:uppercase;letter-spacing:.03em}
.cf-field small{font-size:12px;color:#667085}.cf-field small.bad{color:#b42318;font-weight:700}
.cf-in{width:100%;padding:10px 12px;border:1px solid #d0d5dd;border-radius:9px;font-size:14px;font-family:inherit;background:#fff;resize:vertical}
.cf-in:focus{outline:2px solid #bcd2ea;border-color:#1c5799}
.cf-two{display:grid;gap:0 12px;grid-template-columns:1fr}
@media(min-width:640px){.cf-two{grid-template-columns:1fr 1fr}}
.cf-seg{display:flex;gap:6px;flex-wrap:wrap}
.cf-seg button{padding:9px 14px;border-radius:9px;border:1px solid #d0d5dd;background:#fff;font-weight:700;font-size:13.5px;cursor:pointer;font-family:inherit;color:#344054}
.cf-seg button.on{background:#1c5799;border-color:#1c5799;color:#fff}
.cf-toggle{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:left;background:none;border:0;padding:12px 0 2px;cursor:pointer;font-family:inherit;margin-top:6px}
.cf-toggle b{display:block;font-size:14px;color:#1f2937}.cf-toggle small{display:block;font-size:12px;color:#667085;margin-top:2px}
.sw{flex:0 0 42px;height:24px;border-radius:99px;background:#d0d5dd;position:relative;transition:background .15s;margin-top:1px}
.sw i{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left .15s;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.sw.on{background:#16a34a}.sw.on i{left:21px}
.cf-num{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.cf-num button{width:38px;height:38px;border-radius:9px;border:1px solid #d0d5dd;background:#fff;font-size:18px;font-weight:700;cursor:pointer;color:#344054}
.cf-num input{width:72px;height:38px;text-align:center;border:1px solid #d0d5dd;border-radius:9px;font-size:16px;font-weight:800;font-family:inherit}
.cf-num span{font-size:13px;color:#475467;margin-left:4px}
.cf-btn{padding:10px 16px;border-radius:9px;border:1px solid #d0d5dd;background:#fff;font-weight:700;font-size:13.5px;cursor:pointer;font-family:inherit;color:#344054}
.cf-btn.pri{background:#16a34a;border-color:#16a34a;color:#fff}
.cf-btn:disabled{opacity:.6;cursor:default}
.cf-test{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid #eef2f6}
.cf-ticket{display:grid;gap:0 14px;grid-template-columns:minmax(0,1fr)}
@media(min-width:1100px){.cf-ticket{grid-template-columns:minmax(0,1fr) 300px}.cf-ticket .cf-preview{grid-column:2;grid-row:1 / span 2;position:sticky;top:calc(var(--adm-top-h,0px) + 12px);align-self:start}}
.cf-preview{margin-bottom:12px}
.cf-paper{background:#fff;color:#000;font-family:"Courier New",ui-monospace,monospace;line-height:1.35;padding:14px 12px;border-radius:4px;box-shadow:0 6px 20px rgba(15,58,107,.15);margin:0 auto;overflow-wrap:anywhere}
.cf-reset{background:none;border:0;color:#667085;font-size:12.5px;text-decoration:underline;cursor:pointer;font-family:inherit;padding:4px 0}
.cf-bar{position:fixed;left:0;right:0;bottom:0;z-index:30;background:#fff;border-top:1px solid #dbe4ef;box-shadow:0 -6px 20px rgba(15,58,107,.08);padding:10px max(16px,calc((100vw - 1180px)/2));display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.cf-bar .ok{color:#047857;font-weight:700;font-size:13.5px}.cf-bar .bad{color:#b42318;font-weight:700;font-size:13.5px}
.cf-bar .pend{color:#b45309;font-weight:700;font-size:13.5px}
`;
