// ═══════════════════════════════════════════════════════════════════
// MÓDULOS OPCIONALES ("extras")
// Cada módulo vive en su carpeta: src/extras/<nombre>/ (más sus páginas y API propias).
// Se instala extrayendo su zip: el sistema lo encuentra solo al compilar, no hay que
// tocar ningún archivo. Sin módulos instalados, no cambia nada.
//
//   src/extras/<nombre>/modulo.ts   → datos del módulo y sus secciones del menú
//   src/extras/<nombre>/slots.tsx   → botones que suma en pantallas existentes (ver components/Slot.tsx)
// ═══════════════════════════════════════════════════════════════════
import type { Section } from "@/lib/sections";

export type ExtraModulo = {
  id: string;
  nombre: string;
  secciones?: Section[];
};

declare const require: { context: (dir: string, sub: boolean, re: RegExp) => { keys(): string[]; (k: string): any } };

let cache: ExtraModulo[] | null = null;
export function extraModulos(): ExtraModulo[] {
  if (cache) return cache;
  // webpack incluye solo los archivos que existan al compilar
  const ctx = require.context("../extras", true, /^\.\/[^/]+\/modulo\.ts$/);
  cache = ctx.keys().map((k) => ctx(k).default as ExtraModulo).filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
  return cache;
}

export const extraSections = (): Section[] => extraModulos().flatMap((m) => m.secciones || []);
