// POST → registro de mayorista { name, phone }
import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { limitByIp } from "@/lib/ratelimit";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const limited = await limitByIp(req, "wreg", 5, 10 * 60);
  if (limited) return limited;

  const b = await req.json().catch(() => ({}));
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 100) : "";
  const phone = typeof b.phone === "string" ? b.phone.trim().slice(0, 30) : "";
  if (name.length < 2 || phone.replace(/\D/g, "").length < 6)
    return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });

  await queryOne(
    `INSERT INTO wholesale_customers (name, phone, email) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id`,
    [name, phone, ""]
  );
  return NextResponse.json({ ok: true }, { status: 201 });
}
