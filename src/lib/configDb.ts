// Configuración del negocio: lectura y guardado en la base (SOLO SERVIDOR).
// Se guarda unos segundos en memoria para no consultar la base en cada pedido.
import { pool } from "@/lib/db";
import { CONFIG_KEYS, configFromRows, parseConfigValue, type Config } from "@/lib/config";

const g = globalThis as unknown as { cfgCache?: { at: number; value: Config } };
const TTL = 15_000;

export async function getConfig(): Promise<Config> {
  const hit = g.cfgCache;
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const { rows } = await pool.query(
    `SELECT key, value FROM business_settings WHERE key = ANY($1::text[])`, [CONFIG_KEYS]
  );
  const value = configFromRows(rows);
  g.cfgCache = { at: Date.now(), value };
  return value;
}

/** Guarda solo las claves válidas que vengan. Devuelve los errores por campo (si hay). */
export async function saveConfig(input: Record<string, unknown>): Promise<{ config: Config; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  const pairs: [string, string][] = [];
  for (const k of CONFIG_KEYS) {
    if (!(k in input)) continue;
    const v = parseConfigValue(k, input[k]);
    if (v === null) { errors[k] = "Valor inválido"; continue; }
    pairs.push([k, String(v)]);
  }
  if (!Object.keys(errors).length && pairs.length) {
    await pool.query(
      `INSERT INTO business_settings (key, value)
       SELECT * FROM UNNEST($1::text[], $2::text[])
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [pairs.map((p) => p[0]), pairs.map((p) => p[1])]
    );
  }
  g.cfgCache = undefined;
  return { config: await getConfig(), errors };
}
