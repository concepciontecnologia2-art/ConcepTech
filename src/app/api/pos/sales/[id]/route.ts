// GET → una venta con todo lo necesario para imprimir el ticket (80 mm)
//       + los datos del negocio que van en el encabezado
//       + share_key: clave del link público para mandar el ticket por WhatsApp.
// PATCH → modificar una venta ya hecha (solo el dueño, desde Contabilidad o Caja)
//   { payments?: [{ method: "cash"|"transfer", amount }], customer_id?: number|null }
//   • Forma de pago: la suma tiene que dar el total de la venta.
//   • Cliente: se cambia o se saca (null = consumidor final).
//   Cada cambio queda anotado en la venta.
import { NextRequest, NextResponse } from "next/server";
import { requireUser, requireOwner, errorResponse, withTransaction, PosError } from "@/lib/pos";
import { getTicketData } from "@/lib/ticket";
import { ticketKey } from "@/lib/auth";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const unauth = requireUser(req); if (unauth) return unauth;
  try {
    const raw = (await params).id;
    if (!/^\d{1,9}$/.test(raw)) throw new PosError("Venta inválida", 404);
    const data = await getTicketData(Number(raw));
    if (!data) throw new PosError("La venta no existe", 404);
    return NextResponse.json({ ...data, share_key: ticketKey(Number(raw)) });
  } catch (e) { return errorResponse(e); }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const METODO: Record<string, string> = { cash: "Efectivo", transfer: "Transferencia" };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const unauth = requireOwner(req); if (unauth) return unauth;
  try {
    const raw = (await params).id;
    if (!/^\d{1,9}$/.test(raw)) throw new PosError("Venta inválida", 404);
    const saleId = Number(raw);
    const b = await req.json().catch(() => ({}));
    const changePay = Array.isArray(b.payments);
    const changeCli = "customer_id" in b;
    if (!changePay && !changeCli) throw new PosError("No hay nada para cambiar");

    await withTransaction(async (c) => {
      const { rows: [s] } = await c.query(
        `SELECT id, status, total::float AS total, customer_id FROM sales WHERE id = $1 FOR UPDATE`, [saleId]
      );
      if (!s) throw new PosError("La venta no existe", 404);
      if (s.status !== "completed") throw new PosError("La venta está anulada", 409);
      const notas: string[] = [];

      if (changePay) {
        const pays = (b.payments as any[]).map((p) => ({ method: String(p?.method), amount: r2(Number(p?.amount)) }))
          .filter((p) => p.amount > 0);
        if (!pays.length) throw new PosError("Indicá la forma de pago");
        if (pays.some((p) => !METODO[p.method] || !Number.isFinite(p.amount))) throw new PosError("Forma de pago inválida");
        const sum = r2(pays.reduce((a, p) => a + p.amount, 0));
        if (Math.abs(sum - s.total) > 0.01) throw new PosError(`Los pagos suman $ ${sum.toLocaleString("es-AR")} y la venta es de $ ${s.total.toLocaleString("es-AR")}`);
        const { rows: prev } = await c.query(`SELECT method FROM sale_payments WHERE sale_id = $1`, [saleId]);
        if (prev.some((p: any) => !METODO[p.method]))
          throw new PosError("Esta venta tiene una parte a cuenta corriente: el pago no se puede cambiar desde acá", 409);
        await c.query(`DELETE FROM sale_payments WHERE sale_id = $1`, [saleId]);
        for (const p of pays) {
          await c.query(`INSERT INTO sale_payments (sale_id, method, amount) VALUES ($1, $2, $3)`, [saleId, p.method, p.amount]);
        }
        notas.push(`Pago cambiado a ${pays.map((p) => `${METODO[p.method]} $ ${p.amount.toLocaleString("es-AR")}`).join(" + ")}`);
      }

      if (changeCli) {
        const cid = b.customer_id === null || b.customer_id === "" ? null : Number(b.customer_id);
        if (cid !== null && !Number.isInteger(cid)) throw new PosError("Cliente inválido");
        let nombre = "Consumidor final";
        if (cid !== null) {
          const { rows: [cu] } = await c.query(`SELECT name FROM customers WHERE id = $1`, [cid]);
          if (!cu) throw new PosError("El cliente no existe", 404);
          nombre = cu.name;
        }
        if (cid !== s.customer_id) {
          await c.query(`UPDATE sales SET customer_id = $1 WHERE id = $2`, [cid, saleId]);
          notas.push(`Cliente cambiado a ${nombre}`);
        }
      }

      if (notas.length) {
        const nota = notas.join(" · ").slice(0, 300);
        await c.query(
          `UPDATE sales SET notes = CASE WHEN COALESCE(notes, '') = '' THEN $1 ELSE notes || ' · ' || $1 END WHERE id = $2`,
          [nota, saleId]
        );
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
