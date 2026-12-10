// (lo usan el admin y los vendedores)
// GET  ?session_id= → ventas de una sesión (por defecto, la caja abierta)
// GET  ?todas=1&desde=AAAA-MM-DD&hasta=AAAA-MM-DD&q=&estado=all|cash|transfer|voided&offset=
//      → TODAS las ventas (cualquier caja), de a 30, con el resumen del período (Contabilidad, solo el dueño)
// POST → registrar venta de mostrador
//   { items: [{ product_id, quantity }], price_list: "retail"|"wholesale",
//     discount: number, payments: [{ method: "cash"|"transfer", amount }], customer_id?, notes? }
//
// Los precios SIEMPRE se toman de la base (nunca del navegador).
// Todo corre en una transacción: si falta stock de un producto, no se graba nada.
import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser, getOwner } from "@/lib/auth";
import { requireUser, requireOwner, errorResponse, getOpenSessionId, cerrarCajaVencida, PosError } from "@/lib/pos";
import { registrarVenta } from "@/lib/ventas";
export const dynamic = "force-dynamic";

const TZ = "America/Argentina/Tucuman";
const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T12:00:00Z"));
const PAGE = 30;
const SALE_COLS = `s.id, s.price_list, s.status, s.created_at, s.voided_at, s.void_reason, s.notes,
              s.customer_id, cu.name AS customer_name, s.seller_name, s.cash_session_id,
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
              ), '[]') AS payments`;

/** Todas las ventas del período (Contabilidad): filtros y búsqueda en la base, de a PAGE */
async function todas(req: NextRequest) {
  const unauth = requireOwner(req); if (unauth) return unauth;
  const sp = req.nextUrl.searchParams;
  const desde = sp.get("desde"), hasta = sp.get("hasta");
  if (!isDate(desde) || !isDate(hasta)) throw new PosError("Elegí las fechas");
  if (desde! > hasta!) throw new PosError("La fecha de inicio es posterior a la de fin");
  const offset = Math.max(0, Math.trunc(Number(sp.get("offset")) || 0));
  const estado = sp.get("estado") || "all";
  const words = (sp.get("q") || "").trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);

  const where: string[] = [
    `s.created_at >= ($1::date)::timestamp AT TIME ZONE $3`,
    `s.created_at <  ($2::date + 1)::timestamp AT TIME ZONE $3`,
  ];
  const args: unknown[] = [desde, hasta, TZ];
  if (estado === "voided") where.push(`s.status = 'voided'`);
  else if (estado === "cash" || estado === "transfer") {
    args.push(estado);
    where.push(`s.status = 'completed' AND EXISTS (SELECT 1 FROM sale_payments sp WHERE sp.sale_id = s.id AND sp.method = $${args.length})`);
  }
  for (const w of words) {
    const id = w.replace(/^#/, "");
    args.push(`%${w}%`);
    const n = args.length;
    const conds = [
      `LOWER(COALESCE(cu.name, 'consumidor final')) LIKE $${n}`,
      `LOWER(COALESCE(s.seller_name, '')) LIKE $${n}`,
      `EXISTS (SELECT 1 FROM sale_items si WHERE si.sale_id = s.id AND LOWER(si.product_name) LIKE $${n})`,
    ];
    if (/^\d{1,9}$/.test(id)) { args.push(Number(id)); conds.push(`s.id = $${args.length}`); }
    where.push(`(${conds.join(" OR ")})`);
  }
  const W = where.join(" AND ");

  const [{ rows }, { rows: [r] }] = await Promise.all([
    pool.query(
      `SELECT ${SALE_COLS}, cs.status AS session_status
       FROM sales s
       LEFT JOIN customers cu ON cu.id = s.customer_id
       LEFT JOIN cash_sessions cs ON cs.id = s.cash_session_id
       WHERE ${W}
       ORDER BY s.id DESC
       LIMIT ${PAGE + 1} OFFSET ${offset}`, args),
    // Resumen de lo filtrado (sin contar las anuladas en los montos)
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE s.status = 'completed')::int AS count,
              COUNT(*) FILTER (WHERE s.status = 'voided')::int AS voided,
              COALESCE(SUM(s.total) FILTER (WHERE s.status = 'completed'), 0)::float AS total,
              COALESCE((SELECT SUM(sp.amount) FROM sale_payments sp JOIN sales s2 ON s2.id = sp.sale_id
                        WHERE sp.method = 'cash' AND s2.status = 'completed' AND s2.id IN (SELECT s.id FROM sales s LEFT JOIN customers cu ON cu.id = s.customer_id WHERE ${W})), 0)::float AS cash,
              COALESCE((SELECT SUM(sp.amount) FROM sale_payments sp JOIN sales s2 ON s2.id = sp.sale_id
                        WHERE sp.method = 'transfer' AND s2.status = 'completed' AND s2.id IN (SELECT s.id FROM sales s LEFT JOIN customers cu ON cu.id = s.customer_id WHERE ${W})), 0)::float AS transfer,
              COALESCE((SELECT SUM(si.quantity) FROM sale_items si JOIN sales s2 ON s2.id = si.sale_id
                        WHERE s2.status = 'completed' AND s2.id IN (SELECT s.id FROM sales s LEFT JOIN customers cu ON cu.id = s.customer_id WHERE ${W})), 0)::int AS units
       FROM sales s LEFT JOIN customers cu ON cu.id = s.customer_id
       WHERE ${W}`, args),
  ]);
  return NextResponse.json({ rows: rows.slice(0, PAGE), has_more: rows.length > PAGE, resumen: r });
}

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("todas") === "1") {
    try { return await todas(req); } catch (e) { return errorResponse(e); }
  }
  const unauth = requireUser(req); if (unauth) return unauth;
  try {
    // Un vendedor solo ve las ventas de la caja abierta; el admin puede pedir una caja vieja
    const param = req.nextUrl.searchParams.get("session_id");
    if (param && !/^\d{1,9}$/.test(param)) throw new PosError("Caja inválida");
    const isAdmin = !!getOwner(req);
    if (!(param && isAdmin)) await cerrarCajaVencida();
    const sessionId = param && isAdmin ? Number(param) : await getOpenSessionId(pool);
    if (!sessionId) return NextResponse.json([]);

    const { rows } = await pool.query(
      `SELECT ${SALE_COLS}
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
    // pedido_id: venta armada desde un pedido de la tienda web (Pedidos → "Armar venta")
    const pedidoId = /^\d{1,9}$/.test(String(b.pedido_id ?? "")) ? Number(b.pedido_id) : null;
    const { customer_id: _c, ...sale } = await registrarVenta(b, { seller, pedidoId });
    return NextResponse.json(sale, { status: 201 });
  } catch (e) { return errorResponse(e); }
}
