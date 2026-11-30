// POST { images: [{ mime, data(base64) }], supplier_id? }   — fotos o PDF de la factura
// POST { text: "celda;celda\n…", supplier_id? }              — la factura en Excel/CSV (pasada a texto en el navegador)
//   → la IA lee la factura y se sugiere con qué artículo del sistema va cada renglón.
//   No guarda nada: se guarda recién al confirmar en /api/compras.
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requireAdmin, errorResponse, PosError } from "@/lib/pos";
import { limitByIp } from "@/lib/ratelimit";
import { readInvoice, type InvoiceImage } from "@/lib/gemini";
import { emparejarCompra } from "@/lib/compraMatch";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // la IA puede tardar unos segundos

const MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);

export async function POST(req: NextRequest) {
  const unauth = requireAdmin(req); if (unauth) return unauth;
  try {
    const limited = await limitByIp(req, "compras-ia", 20, 10 * 60);
    if (limited) return limited;

    const b = await req.json().catch(() => ({}));
    // Factura en Excel: llega como texto
    const text = typeof b.text === "string" ? b.text.slice(0, 150_000) : "";
    if (!text && (!Array.isArray(b.images) || b.images.length === 0)) throw new PosError("Subí al menos una foto, un PDF o un Excel");
    if (!text && b.images.length > 4) throw new PosError("Máximo 4 fotos por factura");
    let size = 0;
    const images: InvoiceImage[] = (text ? [] : b.images).map((i: any) => {
      if (!MIMES.has(i?.mime) || typeof i?.data !== "string") throw new PosError("Formato no soportado: usá foto (JPG/PNG) o PDF");
      if (!/^[A-Za-z0-9+/=]+$/.test(i.data.slice(0, 200))) throw new PosError("Archivo inválido");
      size += i.data.length;
      return { mime: i.mime, data: i.data };
    });
    // Vercel acepta hasta 4,5 MB por pedido
    if (size > 4_200_000) throw new PosError("Las fotos son muy pesadas. Probá con menos fotos o un PDF más liviano.");

    const supplierId = Number(b.supplier_id) || null;
    // Categorías (con subcategorías) para que la IA clasifique los productos nuevos
    const { rows: cats } = await pool.query(
      `SELECT c.id, c.name, COALESCE(array_agg(s.name ORDER BY s.name) FILTER (WHERE s.id IS NOT NULL), '{}') AS subs
       FROM categories c LEFT JOIN subcategories s ON s.category_id = c.id
       GROUP BY c.id ORDER BY c.sort_order, c.name`);
    const t0 = Date.now();
    const { data, raw } = await readInvoice(images, cats, text || undefined);

    const { supplier, lines, merged } = await emparejarCompra(data, supplierId, t0);

    return NextResponse.json({ invoice: { ...data, items: undefined }, supplier: supplier ? { id: supplier.id, name: supplier.name } : null, lines, merged, raw });
  } catch (e) { return errorResponse(e); }
}
