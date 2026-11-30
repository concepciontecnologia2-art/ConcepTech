-- ═══════════════════════════════════════════════════════════════════
-- 17 · Marcar las ventas cuyo ticket ya se mandó por WhatsApp
-- En "Ventas de hoy" el botón WhatsApp queda como "✓ Enviado" (desactivado).
-- Se puede correr más de una vez sin problema.
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE sales ADD COLUMN IF NOT EXISTS whatsapp_sent_at TIMESTAMPTZ;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS whatsapp_sent_to TEXT;
