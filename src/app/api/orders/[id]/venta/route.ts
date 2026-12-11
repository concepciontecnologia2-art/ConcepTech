// GET → arma los datos para pasar un pedido web a una venta en "Ventas"
// Devuelve el pedido, el cliente (lo crea si todavía no existía, por teléfono) y cada producto
// con el stock que tendrá disponible al cobrar (el stock actual; los pedidos nuevos no reservan stock).
// Al cobrar, Ventas manda pedido_id: se descuenta lo que realmente se vendió,
// y el pedido queda "Completado" y pagado (ver lib/ventas.ts).
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { requireUser, errorResponse, PosError } from "@/lib/pos";
import { guardarClienteWeb } from "@/lib/clientesWeb";
export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: P) {
  const unauth = requireUser(req); if (unauth) return unauth;
  try {
    const raw = (await params).id;
    if (!/^\d{1,9}$/.test(raw)) throw new PosError("Pedido inválido", 404);
    const { rows: [o] } = await pool.query(
      `SELECT id, customer_name, phone, email, address, sale_type, delivery_type, status, paid,
              total::float AS total, items, stock_reserved
       FROM orders WHERE id = $1`, [Number(raw)]
    );
    if (!o) throw new PosError("El pedido no existe", 404);

    // ¿Ya se pasó a venta? (la venta queda anotada "Pedido web #N")
    const { rows: [ya] } = await pool.query(
      `SELECT id FROM sales WHERE status = 'completed' AND notes ~ ('^Pedido web #' || $1::text || '( |$)') LIMIT 1`, [o.id]
    );
    if (ya) throw new PosError(`El pedido #${o.id} ya se pasó a venta (venta #${ya.id})`, 409);

    const items: { id: number; qty: number; name: string; price: number }[] = Array.isArray(o.items) ? o.items : [];
    const qtyById = new Map<number, number>();
    for (const it of items) {
      const id = Number(it.id), qty = Number(it.qty);
      if (Number.isInteger(id) && qty > 0) qtyById.set(id, (qtyById.get(id) || 0) + qty);
    }
    const ids = [...qtyById.keys()];
    const { rows: prods } = ids.length ? await pool.query(
      `SELECT p.id, p.name, p.sku, p.image_url, p.available, p.stock_quantity,
              p.price_retail::float AS price_retail, p.price_wholesale::float AS price_wholesale,
              c.name AS category_name
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ANY($1::int[])`, [ids]
    ) : { rows: [] as any[] };
    const byId = new Map(prods.map((p: any) => [p.id, p]));

    const lines: any[] = [];
    const missing: string[] = [];
    const seen = new Set<number>();
    for (const it of items) {
      const id = Number(it.id);
      const p: any = byId.get(id);
      if (!p) { missing.push(it.name); continue; }
      if (seen.has(id)) continue;
      seen.add(id);
      const qty = qtyById.get(id) || 0;
      // Solo los pedidos viejos con stock ya descontado lo devuelven al cobrar; los nuevos no reservan nada
      const reserved = o.status === "cancelled" || !o.stock_reserved ? 0 : qty;
      lines.push({
        product: { ...p, stock_quantity: p.stock_quantity + reserved },
        quantity: qty,
        order_price: Number(it.price) || 0,
      });
    }

    // Cliente: el mismo de la sección Clientes (se busca por teléfono; si no está, se crea)
    let customer: { id: number; name: string; phone: string | null; customer_type: string } | null = null;
    try {
      const cid = await guardarClienteWeb(pool, o);
      if (cid) {
        const { rows: [cu] } = await pool.query(`SELECT id, name, phone, customer_type FROM customers WHERE id = $1 AND active`, [cid]);
        if (cu) customer = cu;
      }
    } catch { /* sin cliente: se vende igual */ }

    return NextResponse.json({
      order: { id: o.id, customer_name: o.customer_name, phone: o.phone, sale_type: o.sale_type,
               delivery_type: o.delivery_type, status: o.status, paid: o.paid, total: o.total },
      customer, lines, missing,
    });
  } catch (e) { return errorResponse(e); }
}
