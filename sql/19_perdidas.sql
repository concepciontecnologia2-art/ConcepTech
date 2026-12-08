-- ═══════════════════════════════════════════════════════════════════
-- 19 · Pérdidas de mercadería (Contabilidad → Pérdidas)
-- Productos rotos, devueltos o en mal estado que no se van a vender.
-- Al cargar una pérdida se descuenta del stock y se guarda lo que costaba (precio de costo).
-- Se puede correr más de una vez sin problema.
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS stock_losses (
  id            SERIAL PRIMARY KEY,
  product_id    INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name  TEXT NOT NULL,                     -- queda aunque se borre el artículo
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost     NUMERIC(12,2),                     -- precio de costo al momento de la pérdida
  reason        TEXT NOT NULL CHECK (reason IN ('roto','devuelto','mal_estado','vencido','otro')),
  notes         TEXT,
  created_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  voided_at     TIMESTAMPTZ,                       -- si se deshizo (el stock volvió)
  voided_by     TEXT
);
CREATE INDEX IF NOT EXISTS idx_stock_losses_created ON stock_losses (created_at);
