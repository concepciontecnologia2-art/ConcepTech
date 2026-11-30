-- ═══════════════════════════════════════════════════════════════════
-- 09 · PEDIDOS WEB: el total acepta centavos
-- En producción la columna orders.total era de números enteros y los
-- pedidos con precios con centavos fallaban ("Error interno del servidor").
-- La pasa a NUMERIC(12,2), igual que el resto de los importes del sistema.
-- No borra ni cambia ningún pedido existente. Se puede correr más de una vez.
-- Correr en Neon, rama main.
-- ═══════════════════════════════════════════════════════════════════
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'total') <> 'numeric' THEN
    ALTER TABLE orders ALTER COLUMN total TYPE NUMERIC(12,2) USING total::numeric;
    RAISE NOTICE 'orders.total ahora acepta centavos';
  ELSE
    RAISE NOTICE 'orders.total ya aceptaba centavos, no se cambió nada';
  END IF;
END $$;

-- Control: tiene que decir "numeric"
SELECT column_name, data_type, numeric_precision, numeric_scale
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'total';
