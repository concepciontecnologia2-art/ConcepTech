// CONFIGURACIÓN DEL NEGOCIO
// GET → la configuración (cualquier usuario con sesión: Ventas la usa para sus valores por defecto)
// PUT { clave: valor, ... } → guarda (solo el dueño)
import { NextRequest, NextResponse } from "next/server";
import { requireUser, requireOwner, errorResponse } from "@/lib/pos";
import { getConfig, saveConfig } from "@/lib/configDb";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const unauth = requireUser(req); if (unauth) return unauth;
  try { return NextResponse.json(await getConfig()); }
  catch (e) { return errorResponse(e); }
}

export async function PUT(req: NextRequest) {
  const unauth = requireOwner(req); if (unauth) return unauth;
  try {
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== "object" || Array.isArray(b)) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    const { config, errors } = await saveConfig(b);
    if (Object.keys(errors).length) return NextResponse.json({ error: "Revisá los campos marcados", errors, config }, { status: 400 });
    return NextResponse.json(config);
  } catch (e) { return errorResponse(e); }
}
