-- ═══════════════════════════════════════════════════════════════════
-- 12 · BORRAR LAS VENTAS DE PRUEBA (sección Ventas)
-- Deja en cero el historial de ventas del mostrador:
--   • Borra todas las ventas, con su detalle de productos y sus pagos.
--   • Borra los movimientos de stock de esas ventas y de sus anulaciones
--     (el registro, NO el stock).
--   • La próxima venta vuelve a ser la #1.
--
-- NO toca: el stock actual de los artículos, artículos, clientes,
-- proveedores, compras, pedidos web, Saphirus, ni las cajas / cierres de caja.
--
-- ⚠ NO SE PUEDE DESHACER. Antes, en Neon: Branches → Create branch
--   desde main (ej. "respaldo-antes-de-borrar-ventas"). Si algo sale mal,
--   los datos siguen en esa rama.
--
-- Correr TODO junto en Neon (rama main). Al final muestra que quedó en cero.
-- ═══════════════════════════════════════════════════════════════════
BEGIN;

-- 1) Registro de movimientos de stock de las ventas y sus anulaciones
DELETE FROM stock_movements WHERE type IN ('sale_pos', 'void');

-- 2) Ventas (el detalle de productos y los pagos se borran con ellas)
DELETE FROM sale_payments;
DELETE FROM sale_items;
DELETE FROM sales;

-- 3) Numeración desde #1
SELECT setval(pg_get_serial_sequence('sales', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('sale_items', 'id'), 1, false);
SELECT setval(pg_get_serial_sequence('sale_payments', 'id'), 1, false);

COMMIT;

-- 4) Control: todo tiene que dar 0
SELECT (SELECT COUNT(*) FROM sales)          AS ventas,
       (SELECT COUNT(*) FROM sale_items)     AS productos_vendidos,
       (SELECT COUNT(*) FROM sale_payments)  AS pagos,
       (SELECT COUNT(*) FROM stock_movements WHERE type IN ('sale_pos','void')) AS movimientos_de_venta;
