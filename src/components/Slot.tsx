"use client";
// ═══════════════════════════════════════════════════════════════════
// SLOT: lugar en una pantalla existente donde los módulos opcionales pueden sumar
// botones o paneles. Si no hay módulos instalados, no muestra nada.
//
// Cada módulo exporta en src/extras/<nombre>/slots.tsx:
//   export default { "compras.subir": MiComponente, ... }
//
// Lugares disponibles (y lo que recibe el componente):
//   "pos.cobro"      → Ventas, debajo de Cobrar: { cart, customer, priceList, discount, subtotal, total, ready, onDone(sale, texto?) }
//   "articulo.form"  → ficha de artículo (nuevo o edición): { form, setForm, categories, suppliers }
//   "compras.subir"  → Compras, al lado de "Leer con IA": { supplierId, cargarLectura(respuesta), setError, setLeyendo(bool) }
// ═══════════════════════════════════════════════════════════════════
import type { ComponentType } from "react";

declare const require: { context: (dir: string, sub: boolean, re: RegExp) => { keys(): string[]; (k: string): any } };

type Registro = Record<string, ComponentType<any>>;
let cache: Registro[] | null = null;
function registros(): Registro[] {
  if (cache) return cache;
  const ctx = require.context("../extras", true, /^\.\/[^/]+\/slots\.tsx$/);
  cache = ctx.keys().sort().map((k) => ctx(k).default as Registro).filter(Boolean);
  return cache;
}

export function Slot({ name, ...props }: { name: string } & Record<string, any>) {
  const comps = registros().map((r) => r[name]).filter(Boolean);
  if (!comps.length) return null;
  return <>{comps.map((C, i) => <C key={i} {...props} />)}</>;
}

/** ¿Hay algún módulo que use este lugar? */
export const hasSlot = (name: string) => registros().some((r) => !!r[name]);
