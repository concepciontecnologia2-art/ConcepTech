import { Pool } from "pg";

const g = globalThis as unknown as { pgPool: Pool };

// Conexiones a Neon desde Vercel:
// Neon y Vercel cortan las conexiones que quedan quietas. Si el sistema intenta reusar una
// conexión ya cortada, la consulta queda colgada ~15 s y falla (en Ventas se veía "Buscando…"
// y después "Sin resultados"). Por eso: las quietas se cierran solas a los 10 s, se mantienen
// vivas mientras se usan, y si una lectura falla por conexión cortada se reintenta una vez.
function makePool() {
  const p = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    keepAlive: true,
    allowExitOnIdle: false,
  });
  // Una conexión quieta que se corta no tiene que tirar abajo el servidor
  p.on("error", (e) => console.warn("[db] conexión cortada:", e.message));

  const CORTADA = /terminated|ECONNRESET|EPIPE|ETIMEDOUT|Connection terminated|socket|closed/i;
  const original = p.query.bind(p) as (...a: any[]) => any;
  (p as any).query = (...args: any[]) => {
    if (typeof args[args.length - 1] === "function") return original(...args);   // estilo callback: tal cual
    return original(...args).catch((e: any) => {
      // Solo se reintentan las lecturas: una escritura podría haber quedado hecha
      const sql = String(typeof args[0] === "string" ? args[0] : args[0]?.text || "").trim();
      if (!/^(SELECT|WITH)\b/i.test(sql) || /\b(INSERT|UPDATE|DELETE)\b/i.test(sql) || !CORTADA.test(String(e?.message || e?.code || ""))) throw e;
      console.warn("[db] reintento por conexión cortada:", e.message);
      return original(...args);
    });
  };
  return p;
}

export const pool: Pool = g.pgPool ?? makePool();

if (process.env.NODE_ENV !== "production") g.pgPool = pool;

export async function query<T = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T[]> {
  let retries = 3;
  while (retries > 0) {
    try {
      const { rows } = await pool.query(sql, params);
      return rows as T[];
    } catch (e: any) {
      retries--;
      if (retries === 0) throw e;
      await new Promise(r => setTimeout(r, 500));
    }
  }
  throw new Error("Query failed after retries");
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}