-- =====================================================================
-- SEGURIDAD — límite de intentos (login, pedidos, registro, etc.)
-- Correr en Neon. Se puede correr más de una vez.
-- =====================================================================
CREATE TABLE IF NOT EXISTS rate_limits (
  key           VARCHAR(200) PRIMARY KEY,   -- ej: "login:181.10.20.30"
  window_start  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  count         INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits (window_start);
