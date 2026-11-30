-- =====================================================================
-- AJUSTE MÓDULO 1 — stock_level automático
-- Correr en Neon DESPUÉS de schema_gestion_integral.sql
--
-- Hoy stock_level ('alto'/'medio'/'bajo') lo calcula el panel admin en el
-- navegador. Las ventas web (y ahora las de mostrador) descuentan
-- stock_quantity pero no recalculan stock_level. Este trigger lo calcula
-- solo en la base cada vez que cambia stock_quantity, venga de donde venga.
-- Misma regla que usa el panel: > 10 alto, > 3 medio, resto bajo.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION sync_stock_level()
RETURNS TRIGGER AS $$
BEGIN
  NEW.stock_level := CASE
    WHEN NEW.stock_quantity > 10 THEN 'alto'
    WHEN NEW.stock_quantity > 3  THEN 'medio'
    ELSE 'bajo'
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_stock_level ON products;
CREATE TRIGGER trg_products_stock_level
  BEFORE INSERT OR UPDATE OF stock_quantity ON products
  FOR EACH ROW EXECUTE FUNCTION sync_stock_level();

-- Corrige los productos que hoy tienen el nivel desactualizado
UPDATE products
SET stock_level = CASE
    WHEN stock_quantity > 10 THEN 'alto'
    WHEN stock_quantity > 3  THEN 'medio'
    ELSE 'bajo'
  END
WHERE stock_level IS DISTINCT FROM CASE
    WHEN stock_quantity > 10 THEN 'alto'
    WHEN stock_quantity > 3  THEN 'medio'
    ELSE 'bajo'
  END;

COMMIT;
