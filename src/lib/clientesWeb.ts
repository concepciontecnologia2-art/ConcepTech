// CLIENTES DE LA TIENDA WEB → sección Clientes
// • Cada pedido nuevo de la tienda crea (o completa) el cliente, buscándolo por teléfono.
// • Los pedidos que ya existían se pasan solos la primera vez que se abre Clientes.
//   Después solo se miran los pedidos nuevos (así un cliente borrado a mano no vuelve,
//   salvo que haga otro pedido).
import { pool } from "@/lib/db";
import { normalizePhone } from "@/lib/crm";

type Db = { query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }> };
type PedidoWeb = { customer_name: string; phone: string; email?: string | null; address?: string | null; sale_type?: string | null };

const NOTA = "Cliente de la tienda web";

/** Crea el cliente del pedido, o completa dirección/email si ya existía. Devuelve el id (o null si el teléfono no sirve). */
export async function guardarClienteWeb(db: Db, o: PedidoWeb): Promise<number | null> {
  let phone: string | null = null;
  try { phone = normalizePhone(o.phone); } catch { return null; }
  if (!phone) return null;
  const name = String(o.customer_name || "").replace(/\s+/g, " ").trim().slice(0, 150);
  if (name.length < 2) return null;
  const address = o.address ? String(o.address).trim().slice(0, 300) || null : null;
  const email = o.email ? String(o.email).trim().slice(0, 150) || null : null;

  const { rows: [c] } = await db.query(`SELECT id FROM customers WHERE phone = $1 ORDER BY active DESC, id LIMIT 1`, [phone]);
  if (c) {
    await db.query(
      `UPDATE customers SET address = COALESCE(NULLIF(address, ''), $2), email = COALESCE(NULLIF(email, ''), $3)
       WHERE id = $1 AND ((NULLIF(address, '') IS NULL AND $2::text IS NOT NULL) OR (NULLIF(email, '') IS NULL AND $3::text IS NOT NULL))`,
      [c.id, address, email]);
    return c.id;
  }
  const { rows: [n] } = await db.query(
    `INSERT INTO customers (name, phone, email, address, customer_type, notes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [name, phone, email, address, o.sale_type === "wholesale" ? "wholesale" : "retail", NOTA]);
  return n.id;
}

const g = globalThis as unknown as { clientesWebAt?: number };

/** Pasa a Clientes los pedidos web que todavía no se miraron. Como mucho una vez cada 5 minutos. */
export async function sincronizarClientesWeb(): Promise<void> {
  if (g.clientesWebAt && Date.now() - g.clientesWebAt < 5 * 60_000) return;
  g.clientesWebAt = Date.now();
  const { rows: [s] } = await pool.query(`SELECT value FROM business_settings WHERE key = 'clientes_web_sync'`);
  const desde = s?.value || "1970-01-01T00:00:00Z";
  const { rows: [{ ahora }] } = await pool.query(`SELECT NOW() AS ahora`);
  // De cada teléfono, el pedido más nuevo (tiene los datos más actuales)
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (regexp_replace(phone, '\\D', '', 'g')) customer_name, phone, email, address, sale_type
     FROM orders WHERE created_at > $1::timestamptz
     ORDER BY regexp_replace(phone, '\\D', '', 'g'), created_at DESC LIMIT 2000`, [desde]);
  for (const o of rows) { try { await guardarClienteWeb(pool, o); } catch {} }
  await pool.query(
    `INSERT INTO business_settings (key, value) VALUES ('clientes_web_sync', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [new Date(ahora).toISOString()]);
}
