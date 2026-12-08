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
              COALESCE((SELECT json_agg(json_build_object('name', si.product_name, 'quantity', si.quantity,
                          'unit_price', si.unit_price::float, 'subtotal', si.subtotal::float,
                          'code', COALESCE(NULLIF(p.sku, ''), si.product_id::text),
                          -- Artículo rápido (F10): se vendió sin estar cargado → sin artículo y sin costo
                          'rapido', si.product_id IS NULL AND si.unit_cost IS NULL) ORDER BY si.id)
                        FROM sale_items si LEFT JOIN products p ON p.id = si.product_id
                        WHERE si.sale_id = s.id), '[]') AS items,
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
    iva: cfg.ticket_iva,
    iibb: cfg.ticket_iibb,
    inicio: cfg.ticket_inicio,
  };
  const print = { width: cfg.ticket_width_mm, font: cfg.ticket_font, bold: cfg.ticket_bold, copies: cfg.ticket_copies, format: cfg.print_format };
  return { sale, business, print };
}
