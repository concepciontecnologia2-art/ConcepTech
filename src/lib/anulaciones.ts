// Devolver (anular) unidades de un producto de una venta ya cobrada.
// Lo usan: anular un producto suelto y anular una venta eligiendo cuántas unidades de cada producto se devuelven.
//  • Las unidades vuelven al stock. La cantidad es libre: si se devuelven MÁS unidades de las que tenía la venta
//    (por ejemplo mercadería de un stock viejo), las de más solo suman al stock: no se devuelve plata ni cambia la venta.
//  • Baja el total de la venta (y el descuento en la misma proporción).
//  • Se descuenta lo devuelto de los pagos: primero lo que quedó a cuenta, después efectivo y después transferencia.
//  • Si no le quedan productos, la venta queda anulada entera.
// Se llama dentro de una transacción, con la venta ya validada (estado y caja).
import type { PoolClient } from "pg";
import { PosError } from "@/lib/pos";

const r2 = (n: number) => Math.round(n * 100) / 100;
const PAY_ORDER: Record<string, number> = { account: 0, cash: 1, transfer: 2 };

export async function anularRenglon(
  c: PoolClient, saleId: number, lineId: number, qty: number, reason: string
): Promise<{ voided: boolean; refund: number; total?: number }> {
  const { rows: [s] } = await c.query(
    `SELECT id, status, subtotal::float AS subtotal, discount::float AS discount, notes FROM sales WHERE id = $1 FOR UPDATE`,
    [saleId]
  );
  if (!s) throw new PosError("Venta no encontrada", 404);
  if (s.status === "voided") throw new PosError("La venta ya está anulada", 409);

  const { rows: [it] } = await c.query(
    `SELECT id, product_id, product_name, quantity, unit_price::float AS unit_price, subtotal::float AS subtotal
     FROM sale_items WHERE id = $1 AND sale_id = $2 FOR UPDATE`,
    [lineId, saleId]
  );
  if (!it) throw new PosError("Ese producto ya no está en la venta", 404);
  if (!Number.isInteger(qty) || qty <= 0) throw new PosError("Cantidad inválida");
  if (qty > 100000) throw new PosError("Cantidad inválida");
  const qSale = Math.min(qty, it.quantity);   // lo que sale de la venta (y se devuelve en plata)
  const extra = qty - qSale;                  // lo que solo vuelve al stock

  const { rows: [{ n }] } = await c.query(`SELECT COUNT(*)::int AS n FROM sale_items WHERE sale_id = $1`, [saleId]);
  const whole = n === 1 && qSale === it.quantity;   // era lo único que tenía: se anula la venta entera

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
        [it.product_id, qty, u.stock_quantity - qty, u.stock_quantity, saleId, `Anulado de la venta #${saleId}: ${reason}${extra ? ` (${extra} de más, no figuraban en la venta)` : ""}`]
      );
    }
  }

  const note = `Se anuló ${qSale} × ${it.product_name}${extra ? ` (+${extra} de más al stock)` : ""} (${reason})`;
  if (whole) {
    await c.query(
      `UPDATE sales SET status = 'voided', voided_at = NOW(), void_reason = $1 WHERE id = $2`,
      [note.slice(0, 500), saleId]
    );
    return { voided: true, refund: 0 };
  }

  // 2) Renglón: baja la cantidad o se borra
  const lineSub = r2(it.unit_price * qSale);
  if (qSale === it.quantity) {
    await c.query(`DELETE FROM sale_items WHERE id = $1`, [lineId]);
  } else {
    await c.query(`UPDATE sale_items SET quantity = quantity - $1, subtotal = GREATEST(subtotal - $2, 0) WHERE id = $3`,
      [qSale, lineSub, lineId]);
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
}
