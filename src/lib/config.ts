// ═══════════════════════════════════════════════════════════════════
// CONFIGURACIÓN DEL NEGOCIO (sección Configuración, solo el dueño)
// Se guarda en la tabla business_settings (clave → valor), igual para todas
// las compus y celulares. Lo que no se cargó usa el valor por defecto de acá.
// Este archivo se puede importar desde el navegador (tipos y valores por defecto);
// la lectura y guardado en la base están en lib/configDb.ts (solo servidor).
// ═══════════════════════════════════════════════════════════════════

export type Config = {
  // ── Impresora y ticket ──
  business_name: string;
  ticket_address: string;
  ticket_phone: string;
  ticket_cuit: string;
  ticket_header: string;
  ticket_footer: string;
  ticket_width_mm: 58 | 80;            // ancho del rollo en mm
  ticket_font: "chica" | "normal" | "grande";
  ticket_bold: boolean;                // letra del ticket en negrita (si en la térmica sale muy clarita)
  ticket_copies: 1 | 2 | 3;
  print_format: "ticket" | "a4";    // qué imprime el botón Imprimir: ticket de rollo u hoja A4
  ticket_iva: string;               // datos extra que salen en la hoja A4 (opcionales)
  ticket_iibb: string;
  ticket_inicio: string;
  // ── Ventas ──
  pos_price_list: "wholesale" | "retail";
  pos_payment: "cash" | "transfer";
  pos_print: boolean;               // "Imprimir: Sí" prendido al entrar a Ventas
  pos_confirm: boolean;             // ventana de confirmación antes de cobrar
  wa_mode: "web" | "app";           // en la compu: WhatsApp Web o la aplicación instalada
  // ── Stock y pedidos ──
  stock_reorder_at: number;         // con esta cantidad o menos aparece en "Pedidos a proveedores"
  stock_low_max: number;            // "Stock bajo" = de 1 hasta este número
  order_qty: number;                // cantidad que se pide por defecto
  // ── Apariencia ──
  ui_font: 100 | 110 | 120;         // tamaño de letra del sistema (%)
  ui_zebra: boolean;                // renglones alternados en los listados
};

export const CONFIG_DEFAULTS: Config = {
  business_name: "Concepción Tecnología",
  ticket_address: "Independencia 450 - Concepción, Tucumán",
  ticket_phone: "3865 630488",
  ticket_cuit: "",
  ticket_header: "",
  ticket_footer: "¡Gracias por su compra!",
  ticket_width_mm: 80,
  ticket_font: "normal",
  ticket_bold: false,
  ticket_copies: 1,
  print_format: "ticket",
  ticket_iva: "",
  ticket_iibb: "",
  ticket_inicio: "",
  pos_price_list: "wholesale",
  pos_payment: "cash",
  pos_print: false,
  pos_confirm: true,
  wa_mode: "web",
  stock_reorder_at: 2,
  stock_low_max: 3,
  order_qty: 10,
  ui_font: 100,
  ui_zebra: true,
};

export const CONFIG_KEYS = Object.keys(CONFIG_DEFAULTS) as (keyof Config)[];

const TEXT_MAX: Partial<Record<keyof Config, number>> = {
  business_name: 60, ticket_address: 120, ticket_phone: 40, ticket_cuit: 30, ticket_header: 300, ticket_footer: 300,
  ticket_iva: 60, ticket_iibb: 40, ticket_inicio: 20,
};
const int = (v: unknown, min: number, max: number) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const bool = (v: unknown) => (v === true || v === "true" || v === "1" ? true : v === false || v === "false" || v === "0" ? false : null);
const oneOf = <T,>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : list.find((x) => String(x) === String(v)) ?? null);

/** Convierte un valor (de la base o del formulario) al tipo correcto; null si no es válido */
export function parseConfigValue<K extends keyof Config>(key: K, raw: unknown): Config[K] | null {
  const def = CONFIG_DEFAULTS[key];
  if (typeof def === "string") {
    const max = TEXT_MAX[key] ?? 120;
    const t = String(raw ?? "").replace(/\r\n/g, "\n").trim();
    if (key === "business_name" && !t) return null;
    return (t.length <= max ? t : t.slice(0, max)) as Config[K];
  }
  if (typeof def === "boolean") return bool(raw) as Config[K] | null;
  switch (key) {
    case "ticket_width_mm":   return oneOf(raw, [58, 80] as const) as Config[K] | null;
    case "ticket_font":    return oneOf(raw, ["chica", "normal", "grande"] as const) as Config[K] | null;
    case "ticket_copies":  return oneOf(raw, [1, 2, 3] as const) as Config[K] | null;
    case "print_format":   return oneOf(raw, ["ticket", "a4"] as const) as Config[K] | null;
    case "pos_price_list": return oneOf(raw, ["wholesale", "retail"] as const) as Config[K] | null;
    case "pos_payment":    return oneOf(raw, ["cash", "transfer"] as const) as Config[K] | null;
    case "wa_mode":        return oneOf(raw, ["web", "app"] as const) as Config[K] | null;
    case "stock_reorder_at": return int(raw, 0, 100) as Config[K] | null;
    case "stock_low_max":    return int(raw, 1, 100) as Config[K] | null;
    case "order_qty":        return int(raw, 1, 999) as Config[K] | null;
    case "ui_font":        return oneOf(raw, [100, 110, 120] as const) as Config[K] | null;
  }
  return null;
}

/** Arma la configuración completa a partir de las filas guardadas */
export function configFromRows(rows: { key: string; value: string | null }[]): Config {
  const c: Config = { ...CONFIG_DEFAULTS };
  for (const r of rows) {
    if (!(CONFIG_KEYS as string[]).includes(r.key)) continue;
    const v = parseConfigValue(r.key as keyof Config, r.value);
    if (v === null || v === "") continue;   // vacío = valor por defecto (como imprimía el ticket antes)
    (c as any)[r.key] = v;
  }
  return c;
}

/** Categorías numeradas como en el programa anterior: "1 · Modulos", "2 · Tapas Traseras"…
 *  El número es el orden de la categoría (el mismo de la tienda). Escribiendo el número con
 *  el teclado en la lista desplegable, se elige esa categoría. */
export const catLabel = (index: number, name: string) => `${index + 1} · ${name}`;
