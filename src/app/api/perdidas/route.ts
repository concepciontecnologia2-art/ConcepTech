// Pérdidas de mercadería (solo el dueño) — Contabilidad → Pérdidas
// GET  ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD → lista del período + totales (al costo)
// POST { product_id, quantity, reason, notes? } → descuenta del stock y registra la pérdida
// Necesita el SQL 19 (tabla stock_losses).
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requireOwner, errorResponse, withTransaction, PosError } from "@/lib/pos";
import { getSessionUser } from "@/lib/auth";
export const dynamic = "force-dynamic";

const TZ = "America/Argentina/Tucuman";
const MOTIVOS = ["roto", "devuelto", "mal_estado", "vencido", "otro"] as const;
const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));
const sinTabla = (e: any) => e?.code === "42P01";

export async function GET(req: NextRequest) {
  const unauth = requireOwner(req); if (unauth) return unauth;
  try {
    const sp = req.nextUrl.searchParams;
    const desde = sp.get("desde"), hasta = sp.get("hasta");
    if (!isDate(desde) || !isDate(hasta)) throw new PosError("Elegí las fechas");
    const P = [desde, hasta, TZ];
    const RANGE = `created_at >= ($1::date)::timestamp AT TIME ZONE $3 AND created_at < ($2::date + 1)::timestamp AT TIME ZONE $3`;
    try {
      const [list, tot] = await Promise.all([
        pool.query(
          `SELECT id, product_id, product_name, quantity, unit_cost::float AS unit_cost, reason, notes,
                  created_by, created_at, voided_at, voided_by
           FROM stock_losses WHERE ${RANGE} ORDER BY id DESC LIMIT 500`, P),
        pool.query(
          `SELECT reason, COUNT(*)::int AS count, SUM(quantity)::int AS units,
                  COALESCE(SUM(quantity * unit_cost), 0)::float AS cost,
                  COUNT(*) FILTER (WHERE unit_cost IS NULL OR unit_cost = 0)::int AS no_cost
           FROM stock_losses WHERE ${RANGE} AND voided_at IS NULL GROUP BY reason`, P),
      ]);
      const total = tot.rows.reduce((a: any, r: any) => ({
        count: a.count + r.count, units: a.units + r.units, cost: a.cost + r.cost, no_cost: a.no_cost + r.no_cost,
      }), { count: 0, units: 0, cost: 0, no_cost: 0 });
      return NextResponse.json({ rows: list.rows, byReason: tot.rows, total, ready: true });
    } catch (e) {
      if (sinTabla(e)) return NextResponse.json({ rows: [], byReason: [], total: { count: 0, units: 0, cost: 0, no_cost: 0 }, ready: false });
      throw e;
    }
  } catch (e) { return errorResponse(e); }
}

export async function POST(req: NextRequest) {
  const unauth = requireOwner(req); if (unauth) return unauth;
  try {
    const b = await req.json().catch(() => ({}));
    const productId = Number(b.product_id), qty = Number(b.quantity);
    const reason = String(b.reason || "");
    const notes = (b.notes || "").toString().trim().slice(0, 300) || null;
    if (!Number.isInteger(productId)) throw new PosError("Elegí el artículo");
    if (!Number.isInteger(qty) || qty <= 0 || qty > 100000) throw new PosError("Cantidad inválida");
    if (!(MOTIVOS as readonly string[]).includes(reason)) throw new PosError("Elegí el motivo");
    const who = getSessionUser(req)?.name?.slice(0, 80) || null;

    const loss = await withTransaction(async (c) => {
      const { rows: [p] } = await c.query(
        `SELECT id, name, stock_quantity, cost_price::float AS cost_price FROM products WHERE id = $1 FOR UPDATE`, [productId]
      );
      if (!p) throw new PosError("El artículo no existe", 404);
      // Se puede cargar más de lo que hay en stock (stock viejo / sin cargar): el stock baja hasta 0, nunca queda negativo.
      const antes = Math.max(0, Number(p.stock_quantity) || 0);
      const desc = Math.min(qty, antes);
      const extra = qty - desc;
      const { rows: [l] } = await c.query(
        `INSERT INTO stock_losses (product_id, product_name, quantity, unit_cost, reason, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [p.id, p.name, qty, p.cost_price || null, reason, notes, who]
      );
      if (desc > 0) await c.query(`UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2`, [desc, p.id]);
      await c.query(
        `INSERT INTO stock_movements (product_id, quantity_change, stock_before, stock_after, type, reference_id, notes)
         VALUES ($1, $2, $3, $4, 'adjustment', $5, $6)`,
        [p.id, -desc, p.stock_quantity, p.stock_quantity - desc, l.id, `Pérdida #${l.id} (${reason.replace("_", " ")})${extra > 0 ? ` [${extra} de más, sin stock]` : ""}${notes ? `: ${notes}` : ""}`.slice(0, 300)]
      );
      return { id: l.id, product: p.name, stock: p.stock_quantity - desc };
    });
    return NextResponse.json({ ok: true, ...loss });
  } catch (e) {
    if (sinTabla(e)) return errorResponse(new PosError("Falta correr el SQL 19 (pérdidas) en la base de datos", 409));
    return errorResponse(e);
  }
}
