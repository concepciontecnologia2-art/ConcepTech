// POST { efectivo, por_llegar } → guarda los dos valores que el dueño carga a mano para el
// PATRIMONIO TOTAL de Contabilidad (efectivo + mercadería disponible + mercadería por llegar).
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requireOwner, errorResponse, PosError } from "@/lib/pos";
export const dynamic = "force-dynamic";

const monto = (v: unknown, nombre: string) => {
  const n = Math.round(Number(v) * 100) / 100;
  if (!Number.isFinite(n) || n < 0 || n > 1e12) throw new PosError(`${nombre}: monto inválido`);
  return n;
};

export async function POST(req: NextRequest) {
  const unauth = requireOwner(req); if (unauth) return unauth;
  try {
    const b = await req.json().catch(() => ({}));
    const efectivo = monto(b.efectivo ?? 0, "Efectivo");
    const porLlegar = monto(b.por_llegar ?? 0, "Mercadería por llegar");
    await pool.query(
      `INSERT INTO business_settings (key, value) VALUES ('patrimonio_efectivo', $1), ('patrimonio_por_llegar', $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [String(efectivo), String(porLlegar)]
    );
    return NextResponse.json({ ok: true, efectivo, por_llegar: porLlegar });
  } catch (e) { return errorResponse(e); }
}
