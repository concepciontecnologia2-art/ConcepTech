// Datos de un ticket de venta (los usan el ticket interno y el link público por WhatsApp)
import { pool } from "@/lib/db";
import { getConfig } from "@/lib/configDb";

export async function getTicketData(id: number) {
  const [{ rows: [sale] }, cfg] = await Promise.all([
    pool.query(
      `SELECT s.id, s.status, s.created_at, s.price_list, s.seller_name,
              s.subtotal::float AS subtotal, s.discount::float AS discount, s.total::float AS total,
              cu.name AS customer_name, cu.dni_cuit AS customer_doc, NULLIF(cu.address, '') AS customer_address,
              NULLIF(cu.phone, '') AS customer_phone,
              COALESCE((SELECT json_agg(json_build_object('name', product_name, 'quantity', quantity,
                          'unit_price', unit_price::float, 'subtotal', subtotal::float) ORDER BY id)
                        FROM sale_items WHERE sale_id = s.id), '[]') AS items,
              COALESCE((SELECT json_agg(json_build_object('method', method, 'amount', amount::float) ORDER BY id)
                        FROM sale_payments WHERE sale_id = s.id), '[]') AS payments
       FROM sales s
       LEFT JOIN customers cu ON cu.id = s.customer_id
       WHERE s.id = $1`,
      [id]
    ),
    getConfig(),
  ]);
  if (!sale) return null;
  // Datos del negocio y formato de impresión: Configuración → Impresora y ticket
  const business = {
    name: cfg.business_name,
    phone: cfg.ticket_phone,
    address: cfg.ticket_address,
    cuit: cfg.ticket_cuit,
    header: cfg.ticket_header,
    footer: cfg.ticket_footer,
  };
  const print = { width: cfg.ticket_width_mm, font: cfg.ticket_font, copies: cfg.ticket_copies };
  return { sale, business, print };
}
