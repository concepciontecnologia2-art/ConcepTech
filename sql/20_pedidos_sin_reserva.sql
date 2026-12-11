-- ═══════════════════════════════════════════════════════════════════
-- 20 · Pedidos web: el stock ya no se descuenta al pedir
-- Desde ahora un pedido web NO descuenta stock: se descuenta solo cuando se arma la venta
-- (botón "Armar venta") o cuando se vende en el local.
-- Los pedidos que ya estaban hechos tienen el stock descontado: se marcan con stock_reserved = true
-- para que, al pasarlos a venta o cancelarlos, ese stock se devuelva una sola vez (sin descontar dos veces).
-- Correr ANTES de subir el código nuevo. Se puede correr más de una vez sin problema.
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE orders ADD COLUMN IF NOT EXISTS stock_reserved BOOLEAN NOT NULL DEFAULT FALSE;

-- Pedidos viejos que siguen con el stock descontado: tienen su movimiento de stock al crearse,
-- no están cancelados y todavía no se pasaron a venta.
UPDATE orders o
SET stock_reserved = TRUE
WHERE o.status <> 'cancelled'
  AND o.stock_reserved = FALSE
  AND EXISTS (
    SELECT 1 FROM stock_movements m
    WHERE m.type = 'sale_web' AND m.reference_id = o.id AND m.quantity_change < 0
  )
  AND NOT EXISTS (
    SELECT 1 FROM sales s
    WHERE s.status = 'completed' AND s.notes ~ ('^Pedido web #' || o.id::text || '( |$)')
  );
