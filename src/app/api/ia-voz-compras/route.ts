// MÓDULO IA · CARGA DE STOCK POR VOZ
// POST { audios: [{ mime: "audio/wav", data(base64) }], supplier_id? }
//   → la IA escucha lo que se dictó (productos, cantidades y costos) y se relaciona cada renglón
//     con los artículos del sistema, igual que una factura. No guarda nada: se guarda al confirmar en Compras.
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requireAdmin, errorResponse, PosError } from "@/lib/pos";
import { limitByIp } from "@/lib/ratelimit";
import { askGemini, type InvoiceRead } from "@/lib/gemini";
import { aCastellano } from "@/lib/castellano";
import { emparejarCompra } from "@/lib/compraMatch";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MIMES = new Set(["audio/wav", "audio/x-wav", "audio/mp3", "audio/mpeg", "audio/ogg", "audio/aac", "audio/flac"]);
const SCHEMA = {
  type: "OBJECT",
  properties: {
    transcripcion: { type: "STRING" },
    proveedor: { type: "STRING", nullable: true },
    moneda: { type: "STRING", enum: ["ARS", "USD"] },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          descripcion: { type: "STRING" },
          cantidad: { type: "INTEGER" },
          precio_unitario: { type: "NUMBER", nullable: true },
          codigo: { type: "STRING", nullable: true },
          categoria_id: { type: "INTEGER", nullable: true },
        },
        required: ["descripcion", "cantidad"],
      },
    },
  },
  required: ["transcripcion", "moneda", "items"],
};

const PROMPT = `Sos el encargado de stock de un local de electrónica, accesorios y repuestos de celulares en Argentina.
Te paso uno o más AUDIOS (en orden) donde alguien del local dicta la mercadería que llegó, hablando en castellano rioplatense.
Sacá la lista de productos y devolvé SOLO el JSON pedido:
- "transcripcion": lo que se dijo, en texto, corto y fiel.
- "proveedor": si se nombra de quién es la mercadería; si no, null.
- "moneda": "USD" solo si dice que los precios son en dólares; si no, "ARS".
- "items": un renglón por producto:
  - "descripcion": el producto como lo escribiría el local en el catálogo, en MAYÚSCULAS: TIPO + MARCA + MODELO + detalle (ej. "FUNDA SILICONA SAMSUNG A15 NEGRA", "CARGADOR ROYALCELL 20W TIPO C", "MODULO MOTOROLA E32"). Corregí lo que se entienda mal por el audio (ej. "a quince" = A15, "tipo ce" = TIPO C, "moto" = MOTOROLA).
  - "cantidad": unidades (números dichos en palabras pasalos a número: "una docena" = 12, "media docena" = 6).
  - "precio_unitario": costo por unidad si se dice ("a 4500", "4500 cada uno"); si dice el total del renglón, dividilo por la cantidad; si no dice precio, null.
  - "codigo": null salvo que se dicte un código.
  - "categoria_id": el id de la categoría de la lista que mejor corresponda.
- Si se corrige algo en el audio ("no, eran 12"), usá lo último que se dijo. Si nombra el mismo producto dos veces, sumá las cantidades en un solo renglón.
- Si el audio no tiene productos, devolvé items vacío.`;

export async function POST(req: NextRequest) {
  const unauth = requireAdmin(req); if (unauth) return unauth;
  try {
    const limited = await limitByIp(req, "ia-voz-compras", 20, 10 * 60);
    if (limited) return limited;
    const b = await req.json().catch(() => ({}));
    const audios = Array.isArray(b.audios) ? b.audios.slice(0, 4) : [];
    if (!audios.length) throw new PosError("Grabá al menos un audio");
    let size = 0;
    for (const a of audios) {
      if (!MIMES.has(a?.mime) || typeof a?.data !== "string") throw new PosError("Formato de audio no soportado");
      size += Math.floor((a.data.length * 3) / 4);
    }
    if (size > 4_200_000) throw new PosError("Los audios son muy largos. Mandá menos audios o más cortos.");

    const { rows: cats } = await pool.query(`SELECT id, name FROM categories ORDER BY sort_order, name`);
    const t0 = Date.now();
    let r: any;
    try {
      r = await askGemini([
        { text: `${PROMPT}\n\nCATEGORÍAS DEL LOCAL (id: nombre):\n${cats.map((c: any) => `${c.id}: ${c.name}`).join("\n")}` },
        ...audios.map((a: any) => ({ inline_data: { mime_type: a.mime === "audio/x-wav" ? "audio/wav" : a.mime, data: a.data } })),
      ], SCHEMA, "el audio");
    } catch (err: any) {
      const msg = String(err?.message || "");
      if (err?.status === 503 || msg.includes("503") || msg.toLowerCase().includes("high demand")) {
        throw new PosError("La IA está con mucha demanda en este momento. Esperá unos segundos y volvé a intentarlo.");
      }
      throw err;
    }

    const valid = new Set(cats.map((c: any) => c.id));
    const items = (Array.isArray(r?.items) ? r.items : []).slice(0, 150).map((i: any) => {
      const d = String(i?.descripcion || "").trim().toUpperCase().slice(0, 255);
      const p = Number(i?.precio_unitario);
      return {
        descripcion: d, nombre_es: aCastellano(d), codigo: i?.codigo ? String(i.codigo).slice(0, 60) : null,
        cantidad: Math.max(1, Math.min(9999, Math.round(Number(i?.cantidad) || 1))),
        precio_unitario: Number.isFinite(p) && p > 0 ? Math.round(p * 100) / 100 : null, subtotal: null,
        categoria_id: valid.has(Number(i?.categoria_id)) ? Number(i.categoria_id) : null,
      };
    }).filter((i: any) => i.descripcion);

    const data: InvoiceRead = {
      moneda: r?.moneda === "USD" ? "USD" : "ARS", proveedor: r?.proveedor || null, cuit: null, tipo: "voz",
      iva_discriminado: false, numero: null, fecha: null, total: null, items,
    };
    const supplierId = Number(b.supplier_id) || null;
    const { supplier, lines, merged } = await emparejarCompra(data, supplierId, t0);
    return NextResponse.json({
      invoice: { ...data, items: undefined }, supplier, lines, merged, raw: r,
      transcripcion: String(r?.transcripcion || "").slice(0, 2000),
      emptyMsg: "No se entendieron productos en el audio. Probá de nuevo hablando más cerca del micrófono: producto, cantidad y precio.",
    });
  } catch (e) { return errorResponse(e); }
}