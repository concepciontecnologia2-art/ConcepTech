// ═══════════════════════════════════════════════════════════════════
// REGISTRAR UNA VENTA DE MOSTRADOR (la usa /api/pos/sales y los módulos opcionales)
// Los precios SIEMPRE se toman de la base (nunca del navegador).
// Todo corre en una transacción: si falta stock de un producto, no se graba nada.
// ═══════════════════════════════════════════════════════════════════
import type { PoolClient } from "pg";
import { pool } from "@/lib/db";
import { withTransaction, getOpenSessionId, cerrarCajaVencida, PosError, toCents, fromCents } from "@/lib/pos";

// Cada línea con producto puede traer su propia lista (price_list) y, si se editó a mano, un precio (price).
// La lista se valida contra la base; el precio manual se acepta tal cual (hasta $100.000.000).
type ItemIn = { product_id?: number; quantity: number; quick?: boolean; name?: string; price?: number; price_list?: string };
type ProdLine = { id: number; qty: number; list: "retail" | "wholesale"; overrideCents: number | null };
// "Artículo rápido": algo que no está cargado en el sistema. Se vende con el nombre y precio
// que se escriben en el momento; no toca stock (queda en la venta y en el ticket).
type QuickLine = { name: string; qty: number; unitCents: number };
export type PaymentIn = { method: string; amount: number };
export type VentaInput = {
  items: unknown; price_list?: unknown; discount?: unknown; payments?: unknown;
  customer_id?: unknown; notes?: unknown;
};
export type VentaOpciones = {
  seller: string | null;
  /** métodos de pago aceptados (por defecto efectivo y transferencia) */
  methods?: string[];
  /** exigir cliente (ej.: venta a cuenta corriente) */
  requireCustomer?: boolean;
  /** Venta armada desde un pedido web: el pedido ya había descontado el stock al hacerse.
   *  Dentro de la transacción se devuelve lo reservado, se descuenta lo que se vende y el pedido
   *  queda "Completado" y pagado. */
  pedidoId?: number | null;
  /** se ejecuta dentro de la misma transacción, después de grabar la venta */
  after?: (c: PoolClient, sale: { id: number; total: number; customer_id: number | null }) => Promise<void>;
};

export async function registrarVenta(b: VentaInput, opt: VentaOpciones) {
  const methods = opt.methods || ["cash", "transfer"];
  // ── Validación de entrada ──
  const priceList = b.price_list === "wholesale" ? "wholesale" : "retail";
  if (!Array.isArray(b.items) || b.items.length === 0)
    throw new PosError("La venta no tiene productos");

  // Agrupa líneas repetidas del mismo producto (misma lista y mismo precio)
  const qtyById = new Map<number, number>();
  const prodLines = new Map<string, ProdLine>();
  const quick: QuickLine[] = [];
  for (const it of b.items as ItemIn[]) {
    if (it && it.quick) {
      const name = String(it.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
      const qty = Number(it.quantity);
      const unitCents = toCents(it.price ?? 0);
      if (!name) throw new PosError("Escribí el nombre del artículo rápido");
      if (!Number.isInteger(qty) || qty <= 0 || qty > 9999) throw new PosError("Cantidad inválida");
      if (!Number.isFinite(unitCents) || unitCents <= 0 || unitCents > toCents(100_000_000)) throw new PosError(`Precio inválido: ${name}`);
      quick.push({ name, qty, unitCents });
      continue;
    }
    const id = Number(it.product_id);
    const qty = Number(it.quantity);
    if (!Number.isInteger(id) || id <= 0) throw new PosError("Producto inválido");
    if (!Number.isInteger(qty) || qty <= 0) throw new PosError("Cantidad inválida");
    qtyById.set(id, (qtyById.get(id) || 0) + qty);
    const list: "retail" | "wholesale" = it.price_list === "wholesale" ? "wholesale" : it.price_list === "retail" ? "retail" : priceList;
    let overrideCents: number | null = null;
    if (it.price !== undefined && it.price !== null && (it.price as unknown) !== "") {
      overrideCents = toCents(it.price);
      if (!Number.isFinite(overrideCents) || overrideCents <= 0 || overrideCents > toCents(100_000_000))
        throw new PosError("Precio inválido");
    }
    const key = `${id}|${list}|${overrideCents ?? ""}`;
    const prev = prodLines.get(key);
    if (prev) prev.qty += qty; else prodLines.set(key, { id, qty, list, overrideCents });
  }
  const ids = [...qtyById.keys()];

  const payments: PaymentIn[] = (Array.isArray(b.payments) ? b.payments : [])
    .map((p: any) => ({ method: p.method, amount: Number(p.amount) }))
    .filter((p: PaymentIn) => p.amount > 0);
  for (const p of payments) {
    if (!methods.includes(p.method)) throw new PosError("Método de pago inválido");
    if (!Number.isFinite(p.amount)) throw new PosError("Monto de pago inválido");
  }

  const discountCents = toCents(b.discount || 0);
  if (!Number.isFinite(discountCents) || discountCents < 0) throw new PosError("Descuento inválido");

  // Cliente (opcional, salvo que se exija)
  let customerId: number | null = null;
  if (b.customer_id !== undefined && b.customer_id !== null && b.customer_id !== "") {
    customerId = Number(b.customer_id);
    if (!Number.isInteger(customerId) || customerId <= 0) throw new PosError("Cliente inválido");
    const { rows: [cu] } = await pool.query(`SELECT active FROM customers WHERE id = $1`, [customerId]);
    if (!cu) throw new PosError("El cliente elegido ya no existe", 404);
    if (!cu.active) throw new PosError("El cliente elegido está desactivado");
  }
  if (opt.requireCustomer && !customerId) throw new PosError("Elegí el cliente");

  // Si quedó una caja abierta de un día anterior, se cierra sola (00:00) antes de vender
  await cerrarCajaVencida();

  // ── Transacción ──
  return withTransaction(async (c) => {
    // FOR SHARE: si alguien está cerrando la caja, espera
    const sessionId = await getOpenSessionId(c, "FOR SHARE");
    if (!sessionId) throw new PosError("No hay una caja abierta. Abrí la caja para vender.", 409);

    // Pedido web → venta. Los pedidos nuevos no descuentan stock (se descuenta con esta venta).
    // Solo los pedidos viejos que ya tenían stock descontado (stock_reserved) lo devuelven acá, para no descontar dos veces.
    let notaPedido = "";
    if (opt.pedidoId) {
      const { rows: [o] } = await c.query(`SELECT id, status, items, stock_reserved FROM orders WHERE id = $1 FOR UPDATE`, [opt.pedidoId]);
      if (!o) throw new PosError("El pedido web ya no existe", 404);

    // ¿Ya se pasó a venta? (la venta queda anotada "Pedido web #N")
    const { rows: [ya] } = await c.query(
      `SELECT id FROM sales WHERE status = 'completed' AND notes ~ ('^Pedido web #' || $1::text || '( |$)') LIMIT 1`, [o.id]
    );
    if (ya) throw new PosError(`El pedido #${o.id} ya se pasó a venta (venta #${ya.id})`, 409);
      // Un pedido cancelado ya devolvió su stock: en ese caso no hay nada reservado para devolver
      const res = new Map<number, number>();
      for (const it of (Array.isArray(o.items) ? o.items : [])) {
        const id = Number(it.id), qty = Number(it.qty);
        if (Number.isInteger(id) && qty > 0) res.set(id, (res.get(id) || 0) + qty);
      }
      if (o.status === "cancelled" || !o.stock_reserved) res.clear();
      if (res.size) await c.query(`UPDATE orders SET stock_reserved = FALSE WHERE id = $1`, [o.id]);
      for (const id of [...res.keys()].sort((a, b) => a - b)) {
        const qty = res.get(id)!;
        const { rows: [u] } = await c.query(
          `UPDATE products SET stock_quantity = stock_quantity + $1 WHERE id = $2 RETURNING stock_quantity`, [qty, id]
        );
        if (u) {
          await c.query(
            `INSERT INTO stock_movements (product_id, quantity_change, stock_before, stock_after, type, reference_id, notes)
             VALUES ($1, $2, $3, $4, 'adjustment', $5, $6)`,
            [id, qty, u.stock_quantity - qty, u.stock_quantity, o.id, `Pedido web #${o.id} pasa a venta (vuelve lo reservado)`]
          );
        }
      }
      notaPedido = `Pedido web #${o.id}`;
    }

    // Bloquea los productos (ordenados por id para evitar deadlocks)
    const { rows: products } = ids.length ? await c.query(
      `SELECT id, name, stock_quantity, price_retail, price_wholesale, cost_price
       FROM products WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
      [ids]
    ) : { rows: [] as any[] };
    if (products.length !== ids.length) throw new PosError("Uno de los productos ya no existe", 404);

    // El stock se controla por producto (sumando todas sus líneas, aunque tengan distinto precio)
    for (const p of products) {
      if (p.stock_quantity < qtyById.get(p.id)!)
        throw new PosError(`Stock insuficiente: ${p.name} (quedan ${p.stock_quantity})`, 409);
    }
    const byId = new Map<number, any>(products.map((p: any) => [p.id, p]));
    let subtotalCents = 0;
    const lines = [...prodLines.values()].map((pl) => {
      const p = byId.get(pl.id)!;
      const listCents = toCents(pl.list === "wholesale" ? p.price_wholesale : p.price_retail);
      const unitCents = pl.overrideCents ?? listCents;
      if (!(unitCents > 0))
        throw new PosError(`${p.name} no tiene precio ${pl.list === "wholesale" ? "mayorista" : "minorista"} cargado`);
      const lineCents = unitCents * pl.qty;
      subtotalCents += lineCents;
      return { p, qty: pl.qty, unitCents, lineCents };
    });
    for (const q of quick) subtotalCents += q.unitCents * q.qty;

    if (discountCents > subtotalCents) throw new PosError("El descuento no puede superar el subtotal");
    const totalCents = subtotalCents - discountCents;

    const paidCents = payments.reduce((s, p) => s + toCents(p.amount), 0);
    if (paidCents !== totalCents)
      throw new PosError(
        `Los pagos ($${fromCents(paidCents).toLocaleString("es-AR")}) no coinciden con el total ($${fromCents(totalCents).toLocaleString("es-AR")})`
      );

    const listas = new Set([...prodLines.values()].map((l) => l.list));
    const headerList = listas.size === 1 ? [...listas][0] : priceList;
    const { rows: [s] } = await c.query(
      `INSERT INTO sales (cash_session_id, customer_id, price_list, subtotal, discount, total, notes, seller_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, created_at`,
      [sessionId, customerId, headerList,
       fromCents(subtotalCents), fromCents(discountCents), fromCents(totalCents),
       [notaPedido, b.notes ? String(b.notes) : ""].filter(Boolean).join(" · ").slice(0, 500) || null, opt.seller]
    );

    for (const l of lines) {
      await c.query(
        `INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal, unit_cost)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [s.id, l.p.id, l.p.name, l.qty, fromCents(l.unitCents), fromCents(l.lineCents), l.p.cost_price]
      );
      const { rows: [u] } = await c.query(
        `UPDATE products SET stock_quantity = stock_quantity - $1
         WHERE id = $2 RETURNING stock_quantity`,
        [l.qty, l.p.id]
      );
      await c.query(
        `INSERT INTO stock_movements (product_id, quantity_change, stock_before, stock_after, type, reference_id)
         VALUES ($1, $2, $3, $4, 'sale_pos', $5)`,
        [l.p.id, -l.qty, l.p.stock_quantity, u.stock_quantity, s.id]
      );
    }

    for (const q of quick) {
      await c.query(
        `INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal, unit_cost)
         VALUES ($1, NULL, $2, $3, $4, $5, NULL)`,
        [s.id, q.name, q.qty, fromCents(q.unitCents), fromCents(q.unitCents * q.qty)]
      );
    }

    for (const p of payments) {
      await c.query(
        `INSERT INTO sale_payments (sale_id, method, amount) VALUES ($1, $2, $3)`,
        [s.id, p.method, fromCents(toCents(p.amount))]
      );
    }

    const sale = { id: s.id as number, created_at: s.created_at, total: fromCents(totalCents), customer_id: customerId };
    if (opt.pedidoId) {
      await c.query(`UPDATE orders SET status = 'completed', paid = TRUE, updated_at = NOW() WHERE id = $1`, [opt.pedidoId]);
    }
    if (opt.after) await opt.after(c, sale);
    return sale;
  });
}
