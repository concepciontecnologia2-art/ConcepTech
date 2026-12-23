// Esqueletos grises: se ven al instante, sin texto. Reemplazan a las pantallas de "Cargando…".
const css = `@keyframes skpulse{0%,100%{opacity:.55}50%{opacity:1}}.sk{animation:skpulse 1.4s ease-in-out infinite;border-radius:12px;background:var(--skc)}`;

export function HomeSkeleton() {
  return (
    <div aria-busy="true" style={{ ["--skc" as any]: "#161d27", minHeight: "100vh", background: "#080c10", padding: "14px 14px 40px" }}>
      <style>{css}</style>
      <div className="sk" style={{ height: 52, marginBottom: 14 }} />
      <div className="sk" style={{ height: 150, marginBottom: 16 }} />
      <div style={{ display: "flex", gap: 8, marginBottom: 16, overflow: "hidden" }}>
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="sk" style={{ height: 34, width: 90, flex: "0 0 auto", borderRadius: 20 }} />)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 12 }}>
        {Array.from({ length: 12 }).map((_, i) => <div key={i} className="sk" style={{ height: 230 }} />)}
      </div>
    </div>
  );
}

export function ProductSkeleton({ dark = false }: { dark?: boolean }) {
  return (
    <div aria-busy="true" style={{ ["--skc" as any]: dark ? "#161d27" : "#e8ebef", minHeight: "100vh", background: dark ? "#080c10" : "#f7f8fa", padding: 16, maxWidth: 900, margin: "0 auto" }}>
      <style>{css}</style>
      <div className="sk" style={{ height: 36, width: 120, marginBottom: 14 }} />
      <div className="sk" style={{ height: 320, marginBottom: 16 }} />
      <div className="sk" style={{ height: 26, width: "70%", marginBottom: 10 }} />
      <div className="sk" style={{ height: 22, width: "35%", marginBottom: 18 }} />
      <div className="sk" style={{ height: 48 }} />
    </div>
  );
}

export function RowsSkeleton() {
  return (
    <div aria-busy="true" style={{ ["--skc" as any]: "#e5e7eb", padding: "16px 0", display: "grid", gap: 10 }}>
      <style>{css}</style>
      {[0, 1, 2].map((i) => <div key={i} className="sk" style={{ height: 54 }} />)}
    </div>
  );
}
