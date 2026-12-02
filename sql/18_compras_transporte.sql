-- ═══════════════════════════════════════════════════════════════════
-- 18 · Transporte / envío en las compras
-- En Compras se puede cargar lo que costó el transporte de la mercadería.
-- Se puede correr más de una vez sin problema.
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE purchase_invoices ADD COLUMN IF NOT EXISTS transport_cost NUMERIC(12,2) NOT NULL DEFAULT 0;
-- TRUE = el transporte se repartió en el costo de cada artículo (ya está sumado en sus costos)
ALTER TABLE purchase_invoices ADD COLUMN IF NOT EXISTS transport_in_cost BOOLEAN NOT NULL DEFAULT FALSE;
