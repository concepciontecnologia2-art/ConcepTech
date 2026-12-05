// POST → anular un producto (o parte) de una venta ya cobrada de la caja abierta
// { quantity, reason }   (+ desde_contabilidad: true → el dueño puede corregir ventas de cajas ya cerradas)
// • Las unidades vuelven al stock.
// • Baja el total de la venta (y el descuento en la misma proporción).
// • Se descuenta lo devuelto de los pagos: primero lo que quedó a cuenta, después efectivo y después transferencia.
// • Si no le quedan productos, la venta queda anulada entera.
import { NextRequest, NextResponse } from "next/server";
import { requireUser, errorResponse, withTransaction, PosError } from "@/lib/pos";
import { getOwner } from "@/lib/auth";
export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string; itemId: string }> };
const r2 = (n: number) => Math.round(n * 100) / 100;
const PAY_ORDER: Record<string, number> = { account: 0, cash: 1, transfer: 2 };

export async function POST(req: NextRequest, { params }: P) {
  const unauth = requireUser(req); if (unauth) return unauth;
  try {
    const { id, itemId } = await params;
    const saleId = Number(id), lineId = Number(itemId);
    if (!Number.isInteger(saleId) || !Number.isInteger(lineId)) throw new PosError("Venta inválida");
    const b = await req.json().catch(() => ({}));
    const reason = (b.reason || "").toString().trim().slice(0, 300);
    if (!reason) throw new PosError("Indicá el motivo");
    const qty = Number(b.quantity);
    if (!Number.isInteger(qty) || qty <= 0) throw new PosError("Cantidad inválida");

    const result = await withTransaction(async (c) => {
      const { rows: [s] } = await c.query(
        `SELECT s.id, s.status, s.subtotal::float AS subtotal, s.discount::float AS discount, s.notes,
                cs.status AS session_status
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
        throw new PosError("Solo se pueden modificar ventas de la caja abierta (las de días anteriores, desde Contabilidad)", 409);

      const { rows: [it] } = await c.query(
        `SELECT id, product_id, product_name, quantity, unit_price::float AS unit_price, subtotal::float AS subtotal
         FROM sale_items WHERE id = $1 AND sale_id = $2 FOR UPDATE`,
        [lineId, saleId]
      );
      if (!it) throw new PosError("Ese producto ya no está en la venta", 404);
      if (qty > it.quantity) throw new PosError(`La venta tiene ${it.quantity} ${it.quantity === 1 ? "unidad" : "unidades"} de ese producto`);

      const { rows: [{ n }] } = await c.query(`SELECT COUNT(*)::int AS n FROM sale_items WHERE sale_id = $1`, [saleId]);
      const whole = n === 1 && qty === it.quantity;   // era lo único que tenía: se anula la venta entera

      // 1) Stock de vuelta
      if (it.product_id) {
        const { rows: [u] } = await c.query(
          `UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2 RETURNING stock_quantity`,
          [qty, it.product_id]
        );
        if (u) {
          await c.query(
            `INSERT INTO stock_movements (product_id, quantity_change, stock_before, stock_after, type, reference_id, notes)
             VALUES ($1, $2, $3, $4, 'void', $5, $6)`,
            [it.product_id, qty, u.stock_quantity - qty, u.stock_quantity, saleId, `Anulado de la venta #${saleId}: ${reason}`]
          );
        }
      }

      const note = `Se anuló ${qty} × ${it.product_name} (${reason})`;
      if (whole) {
        await c.query(
          `UPDATE sales SET status = 'voided', voided_at = NOW(), void_reason = $1 WHERE id = $2`,
          [note.slice(0, 500), saleId]
        );
        return { voided: true, refund: 0 };
      }

      // 2) Renglón: baja la cantidad o se borra
      const lineSub = r2(it.unit_price * qty);
      if (qty === it.quantity) {
        await c.query(`DELETE FROM sale_items WHERE id = $1`, [lineId]);
      } else {
        await c.query(`UPDATE sale_items SET quantity = quantity - $1, subtotal = GREATEST(subtotal - $2, 0) WHERE id = $3`,
          [qty, lineSub, lineId]);
      }

      // 3) Totales: el descuento se achica en la misma proporción
      const oldTotal = r2(s.subtotal - s.discount);
      const newSub = r2(Math.max(0, s.subtotal - lineSub));
      const newDisc = s.subtotal > 0 ? r2(s.discount * newSub / s.subtotal) : 0;
      const newTotal = r2(Math.max(0, newSub - newDisc));
      const refund = r2(oldTotal - newTotal);
      await c.query(
        `UPDATE sales SET subtotal = $1, discount = $2, total = $3,
                notes = CASE WHEN COALESCE(notes, '') = '' THEN $4 ELSE notes || ' · ' || $4 END
         WHERE id = $5`,
        [newSub, newDisc, newTotal, note.slice(0, 300), saleId]
      );

      // 4) Pagos: se descuenta lo devuelto
      const { rows: pays } = await c.query(
        `SELECT id, method, amount::float AS amount FROM sale_payments WHERE sale_id = $1 FOR UPDATE`, [saleId]
      );
      pays.sort((a: any, b: any) => (PAY_ORDER[a.method] ?? 9) - (PAY_ORDER[b.method] ?? 9) || a.id - b.id);
      let left = refund;
      for (const p of pays) {
        if (left <= 0) break;
        const take = r2(Math.min(p.amount, left));
        if (r2(p.amount - take) <= 0) await c.query(`DELETE FROM sale_payments WHERE id = $1`, [p.id]);
        else await c.query(`UPDATE sale_payments SET amount = $1 WHERE id = $2`, [r2(p.amount - take), p.id]);
        left = r2(left - take);
      }
      return { voided: false, refund, total: newTotal };
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (e) { return errorResponse(e); }
}
