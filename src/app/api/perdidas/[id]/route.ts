// DELETE → deshacer una pérdida cargada por error: el stock vuelve (solo el dueño)
import { NextRequest, NextResponse } from "next/server";
import { requireOwner, errorResponse, withTransaction, PosError } from "@/lib/pos";
import { getSessionUser } from "@/lib/auth";
export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, { params }: P) {
  const unauth = requireOwner(req); if (unauth) return unauth;
  try {
    const raw = (await params).id;
    if (!/^\d{1,9}$/.test(raw)) throw new PosError("Pérdida inválida", 404);
    const id = Number(raw);
    const who = getSessionUser(req)?.name?.slice(0, 80) || null;
    await withTransaction(async (c) => {
      const { rows: [l] } = await c.query(`SELECT id, product_id, quantity, voided_at FROM stock_losses WHERE id = $1 FOR UPDATE`, [id]);
      if (!l) throw new PosError("La pérdida no existe", 404);
      if (l.voided_at) throw new PosError("Esa pérdida ya se deshizo", 409);
      await c.query(`UPDATE stock_losses SET voided_at = NOW(), voided_by = $1 WHERE id = $2`, [who, id]);
      if (l.product_id) {
        // Devuelve solo lo que realmente se descontó (si se cargó más que el stock, el resto no existía)
        const { rows: [m] } = await c.query(
          `SELECT quantity_change FROM stock_movements WHERE type = 'adjustment' AND reference_id = $1 AND notes LIKE $2 ORDER BY id LIMIT 1`,
          [id, `Pérdida #${id} (%`]
        );
        const back = m ? Math.max(0, -Number(m.quantity_change)) : Number(l.quantity);
        if (back > 0) {
        const { rows: [u] } = await c.query(
          `UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2 RETURNING stock_quantity`, [back, l.product_id]
        );
        if (u) {
          await c.query(
            `INSERT INTO stock_movements (product_id, quantity_change, stock_before, stock_after, type, reference_id, notes)
             VALUES ($1, $2, $3, $4, 'adjustment', $5, $6)`,
            [l.product_id, back, u.stock_quantity - back, u.stock_quantity, id, `Se deshizo la pérdida #${id}`]
          );
        }
        }
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
