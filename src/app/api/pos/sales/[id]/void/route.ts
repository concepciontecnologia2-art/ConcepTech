// POST → anular una venta de la caja abierta { reason }
//        { reason, items: [{ id, quantity }] } → devolver solo esas unidades (devolución parcial, todo en un paso)
//        { reason, desde_contabilidad: true } → el dueño puede anular una venta de una caja ya cerrada
// Devuelve el stock y la venta deja de contar en el arqueo.
import { NextRequest, NextResponse } from "next/server";
import { requireUser, errorResponse, withTransaction, PosError } from "@/lib/pos";
import { getOwner } from "@/lib/auth";
import { anularRenglon } from "@/lib/anulaciones";
export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: P) {
  const unauth = requireUser(req); if (unauth) return unauth;
  try {
    const { id } = await params;
    const saleId = Number(id);
    if (!Number.isInteger(saleId)) throw new PosError("Venta inválida");
    const b = await req.json().catch(() => ({}));
    const reason = (b.reason || "").toString().trim();
    if (!reason) throw new PosError("Indicá el motivo de la anulación");

    await withTransaction(async (c) => {
      const { rows: [s] } = await c.query(
        `SELECT s.id, s.status, cs.status AS session_status
         FROM sales s LEFT JOIN cash_sessions cs ON cs.id = s.cash_session_id
         WHERE s.id = $1 FOR UPDATE OF s`,
        [saleId]
      );
      if (!s) throw new PosError("Venta no encontrada", 404);
      if (s.status === "voided") throw new PosError("La venta ya está anulada", 409);
      // Desde Contabilidad el dueño también puede corregir ventas de cajas ya cerradas
      // (lo que se guardó al cerrar esa caja, como el efectivo contado, no cambia)
      const corrige = b.desde_contabilidad === true && !!getOwner(req);
      if (s.session_status !== "open" && !corrige)
        throw new PosError("Solo se pueden anular ventas de la caja abierta (las de días anteriores, desde Contabilidad)", 409);

      // Devolución parcial: se eligieron unidades de cada producto
      if (Array.isArray(b.items) && b.items.length) {
        const want = new Map<number, number>();
        for (const x of b.items) {
          const lid = Number(x?.id), q = Number(x?.quantity);
          if (!Number.isInteger(lid) || !Number.isInteger(q) || q < 0) throw new PosError("Cantidad inválida");
          if (q > 0) want.set(lid, (want.get(lid) || 0) + q);
        }
        if (!want.size) throw new PosError("Elegí al menos una unidad para devolver");
        const { rows: all } = await c.query(`SELECT id, quantity FROM sale_items WHERE sale_id = $1`, [saleId]);
        const todo = all.length === want.size && all.every((r: any) => want.get(r.id) === r.quantity);
        if (!todo) {
          for (const [lid, q] of [...want.entries()].sort((a, z) => a[0] - z[0])) await anularRenglon(c, saleId, lid, q, reason);
          return;
        }
        // eligió todo: sigue como anulación de la venta entera
      }

      const { rows: items } = await c.query(
        `SELECT product_id, quantity FROM sale_items
         WHERE sale_id = $1 AND product_id IS NOT NULL ORDER BY product_id`,
        [saleId]
      );
      for (const it of items) {
        const { rows: [u] } = await c.query(
          `UPDATE products SET stock_quantity = stock_quantity + $1
           WHERE id = $2 RETURNING stock_quantity`,
          [it.quantity, it.product_id]
        );
        if (!u) continue; // producto borrado: no hay stock que devolver
        await c.query(
          `INSERT INTO stock_movements (product_id, quantity_change, stock_before, stock_after, type, reference_id, notes)
           VALUES ($1, $2, $3, $4, 'void', $5, $6)`,
          [it.product_id, it.quantity, u.stock_quantity - it.quantity, u.stock_quantity, saleId, reason]
        );
      }

      await c.query(
        `UPDATE sales SET status = 'voided', voided_at = NOW(), void_reason = $1 WHERE id = $2`,
        [reason.slice(0, 500), saleId]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
