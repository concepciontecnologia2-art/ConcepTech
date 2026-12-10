"use client";
// Botón "Dictar la compra" en Compras.
// Se graban uno o más audios (hasta 3, de 1 minuto cada uno), la IA saca productos, cantidades y costos,
// y todo pasa a la MISMA revisión que la factura por foto: no se carga nada hasta tocar Confirmar.
import { useEffect, useRef, useState } from "react";

const MAX_SEG = 60;      // por audio
const MAX_AUDIOS = 3;
const RATE = 8000;       // 8 kHz mono: alcanza para voz y mantiene el envío liviano

type Clip = { seg: number; wav: string };
type Props = { supplierId: string | null; cargarLectura: (d: any) => void; setError: (s: string) => void; setLeyendo: (on: boolean) => void };

/** Audio grabado (webm/mp4) → WAV 8 kHz mono en base64 (formato que entiende la IA) */
async function aWav(blob: Blob): Promise<{ b64: string; seg: number }> {
  const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
  const ctx = new AC();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * RATE)), RATE);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
    const out = await off.startRendering();
    const pcm = out.getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    w(36, "data"); view.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const v = Math.max(-1, Math.min(1, pcm[i])); view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
    const bytes = new Uint8Array(view.buffer);
    let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { b64: btoa(bin), seg: Math.round(buf.duration) };
  } finally {
    await ctx.close().catch(() => {});
  }
}

export default function Dictar({ supplierId, cargarLectura, setError, setLeyendo }: Props) {
  const [open, setOpen] = useState(false);
  const [clips, setClips] = useState<Clip[]>([]);
  const [rec, setRec] = useState(false);
  const [seg, setSeg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const mr = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<any>(null);

  const limpiarRecursos = () => {
    clearInterval(timer.current);
    timer.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => () => {
    if (mr.current?.state === "recording") {
      try { mr.current.stop(); } catch {}
    }
    limpiarRecursos();
  }, []);

  const start = async () => {
    setMsg("");
    if (clips.length >= MAX_AUDIOS) return;
    if (!navigator.mediaDevices?.getUserMedia) { setMsg("Este navegador no permite grabar audio."); return; }
    limpiarRecursos();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = async () => {
        limpiarRecursos();
        setRec(false);
        try {
          const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
          chunks.current = [];
          const { b64, seg: dur } = await aWav(blob);
          if (dur < 1) { setMsg("El audio quedó vacío. Probá de nuevo."); return; }
          setClips((c) => (c.length >= MAX_AUDIOS ? c : [...c, { seg: dur, wav: b64 }]));
        } catch { setMsg("No se pudo procesar el audio. Probá de nuevo."); }
      };
      mr.current = r; r.start(); setRec(true); setSeg(0);
      const t0 = Date.now();
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - t0) / 1000); setSeg(s);
        if (s >= MAX_SEG && r.state === "recording") r.stop();
      }, 250);
    } catch {
      limpiarRecursos();
      setRec(false);
      setMsg("No hay permiso para usar el micrófono. Habilitalo en el candado de la barra de direcciones.");
    }
  };

  const stop = () => {
    clearInterval(timer.current);
    timer.current = null;
    if (mr.current?.state === "recording") {
      mr.current.stop();
    } else {
      limpiarRecursos();
      setRec(false);
    }
  };

  const enviar = async () => {
    if (!clips.length || busy) return;
    setBusy(true); setError(""); setMsg(""); setLeyendo(true);
    try {
      const res = await fetch("/api/ia-voz-compras", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audios: clips.map((c) => ({ mime: "audio/wav", data: c.wav })), supplier_id: supplierId || null }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      cargarLectura(d);           // pasa a la revisión (igual que la factura)
      setClips([]); setOpen(false);
      setLeyendo(false);
    } catch (e: any) {
      setLeyendo(false);
      setError(e?.message || "Error al procesar los audios");
    } finally {
      setBusy(false);
    }
  };

  const btn = (bg: string, fg = "#fff") => ({ padding: "9px 14px", borderRadius: 9, border: 0, background: bg, color: fg, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" } as const);
  if (!open) return <button type="button" className="cp-btn" onClick={() => setOpen(true)}>🎤 Dictar la compra</button>;
  return (
    <div style={{ flexBasis: "100%", marginTop: 6, padding: 12, borderRadius: 12, border: "1px dashed #0d9488", background: "#f0fdfa" }}>
      <p style={{ fontSize: 13, fontWeight: 700, color: "#115e59" }}>Dictá lo que llegó: producto, cantidad y costo</p>
      <p style={{ fontSize: 12, color: "#4b5563", margin: "2px 0 10px" }}>Ej.: «Llegaron 10 fundas Samsung A15 negras a 1.800, 5 cargadores Royalcell tipo C a 4.500 y 3 módulos Moto E32». Hasta {MAX_AUDIOS} audios de 1 minuto. Después revisás todo antes de cargar.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {!rec
          ? <button type="button" onClick={start} disabled={busy || clips.length >= MAX_AUDIOS} style={btn(clips.length >= MAX_AUDIOS ? "#9ca3af" : "#dc2626")}>● {clips.length ? "Grabar otro audio" : "Grabar"}</button>
          : <button type="button" onClick={stop} style={btn("#111827")}>■ Terminar ({seg}s / {MAX_SEG}s)</button>}
        {clips.length > 0 && !rec && <button type="button" onClick={enviar} disabled={busy} style={btn("#0d9488")}>{busy ? "Escuchando…" : `✨ Pasar a la lista (${clips.length} audio${clips.length > 1 ? "s" : ""})`}</button>}
        <button type="button" onClick={() => { stop(); setClips([]); setOpen(false); setMsg(""); }} style={btn("#fff", "#374151")}>Cancelar</button>
      </div>
      {clips.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          {clips.map((c, i) => (
            <span key={i} style={{ fontSize: 12, background: "#fff", border: "1px solid #99f6e4", borderRadius: 99, padding: "3px 6px 3px 10px", display: "inline-flex", gap: 6, alignItems: "center" }}>
              🎙 Audio {i + 1} · {c.seg}s
              <audio src={`data:audio/wav;base64,${c.wav}`} controls style={{ height: 24, width: 150 }} />
              <button type="button" onClick={() => setClips((l) => l.filter((_, j) => j !== i))} aria-label="Quitar audio" style={{ border: 0, background: "none", cursor: "pointer", color: "#b91c1c" }}>×</button>
            </span>
          ))}
        </div>
      )}
      {rec && <p style={{ fontSize: 12, color: "#dc2626", marginTop: 8, fontWeight: 700 }}>● Grabando… hablá tranquilo, nombrando cada producto con su cantidad.</p>}
      {msg && <p style={{ fontSize: 12, color: "#b91c1c", marginTop: 8, fontWeight: 600 }}>{msg}</p>}
    </div>
  );
}