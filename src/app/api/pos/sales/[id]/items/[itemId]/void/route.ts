// POST → anular un producto (o parte) de una venta ya cobrada de la caja abierta
// { quantity, reason }   (+ desde_contabilidad: true → el dueño puede corregir ventas de cajas ya cerradas)
// • Las unidades vuelven al stock.
// • Baja el total de la venta (y el descuento en la misma proporción).
// • Se descuenta lo devuelto de los pagos: primero lo que quedó a cuenta, después efectivo y después transferencia.
// • Si no le quedan productos, la venta queda anulada entera.
import { NextRequest, NextResponse } from "next/server";
import { requireUser, errorResponse, withTransaction, PosError } from "@/lib/pos";
import { getOwner } from "@/lib/auth";
import { anularRenglon } from "@/lib/anulaciones";
export const dynamic = "force-dynamic";

type P = { params: Promise<{ id: string; itemId: string }> };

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

      return anularRenglon(c, saleId, lineId, qty, reason);
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (e) { return errorResponse(e); }
}
