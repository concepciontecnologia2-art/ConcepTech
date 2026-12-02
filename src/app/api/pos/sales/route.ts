// (lo usan el admin y los vendedores)
// GET  ?session_id= → ventas de una sesión (por defecto, la caja abierta)
// POST → registrar venta de mostrador
//   { items: [{ product_id, quantity }], price_list: "retail"|"wholesale",
//     discount: number, payments: [{ method: "cash"|"transfer", amount }], customer_id?, notes? }
//
// Los precios SIEMPRE se toman de la base (nunca del navegador).
// Todo corre en una transacción: si falta stock de un producto, no se graba nada.
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser, getOwner } from "@/lib/auth";
import { requireUser, errorResponse, getOpenSessionId, PosError } from "@/lib/pos";
import { registrarVenta } from "@/lib/ventas";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const unauth = requireUser(req); if (unauth) return unauth;
  try {
    // Un vendedor solo ve las ventas de la caja abierta; el admin puede pedir una caja vieja
    const param = req.nextUrl.searchParams.get("session_id");
    if (param && !/^\d{1,9}$/.test(param)) throw new PosError("Caja inválida");
    const isAdmin = !!getOwner(req);
    const sessionId = param && isAdmin ? Number(param) : await getOpenSessionId(pool);
    if (!sessionId) return NextResponse.json([]);

    const { rows } = await pool.query(
      `SELECT s.id, s.price_list, s.status, s.created_at, s.voided_at, s.void_reason, s.notes,
              s.customer_id, cu.name AS customer_name, s.seller_name,
              -- ¿Ya se mandó el ticket por WhatsApp? (to_jsonb: si todavía no se corrió el SQL 17, da vacío y no falla)
              to_jsonb(s)->>'whatsapp_sent_at' AS wa_sent_at, to_jsonb(s)->>'whatsapp_sent_to' AS wa_sent_to,
              s.subtotal::float AS subtotal, s.discount::float AS discount, s.total::float AS total,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'id', si.id, 'product_id', si.product_id, 'name', si.product_name, 'quantity', si.quantity,
                  'unit_price', si.unit_price::float, 'subtotal', si.subtotal::float
                ) ORDER BY si.id)
                FROM sale_items si WHERE si.sale_id = s.id
              ), '[]') AS items,
              COALESCE((
                SELECT json_agg(json_build_object('method', sp.method, 'amount', sp.amount::float) ORDER BY sp.id)
                FROM sale_payments sp WHERE sp.sale_id = s.id
              ), '[]') AS payments
       FROM sales s
       LEFT JOIN customers cu ON cu.id = s.customer_id
       WHERE s.cash_session_id = $1
       ORDER BY s.id DESC`,
      [sessionId]
    );
    return NextResponse.json(rows);
  } catch (e) { return errorResponse(e); }
}

export async function POST(req: NextRequest) {
  const unauth = requireUser(req); if (unauth) return unauth;
  try {
    const b = await req.json().catch(() => ({}));
    const seller = getSessionUser(req)?.name?.slice(0, 80) || null;
    const { customer_id: _c, ...sale } = await registrarVenta(b, { seller });
    return NextResponse.json(sale, { status: 201 });
  } catch (e) { return errorResponse(e); }
}
