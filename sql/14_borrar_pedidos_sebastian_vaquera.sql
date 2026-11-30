-- ═══════════════════════════════════════════════════════════════════
-- 14 · BORRAR PEDIDOS DE "SEBASTIAN VAQUERA" / "LUIS SEBASTIAN VAQUERA"
-- Borra de la sección Pedidos (tienda web / mayorista) todos los pedidos
-- cuyo nombre de cliente contenga "Sebastian Vaquera", con o sin tilde,
-- mayúsculas o minúsculas, y con o sin "Luis" adelante.
--
--  • El STOCK queda como está (igual que con las ventas de prueba).
--    Si querés devolver al stock lo que descontaron esos pedidos, mirá el
--    paso 2 (opcional) más abajo.
--  • Se puede correr más de una vez sin problema.
--
-- RECOMENDADO: antes, en Neon creá una rama de respaldo (Branches → Create
-- branch) por si hay que volver atrás.
-- Correr en Neon (rama main), en este orden.
-- ═══════════════════════════════════════════════════════════════════

-- 1) VER PRIMERO qué pedidos se van a borrar (no cambia nada)
SELECT id, customer_name AS cliente, phone AS telefono, sale_type AS tipo,
       status AS estado, total, created_at AS fecha
FROM orders
WHERE translate(lower(customer_name), 'áéíóú', 'aeiou') LIKE '%sebastian%vaquera%'
ORDER BY id;

-- 2) OPCIONAL — devolver el stock que descontaron esos pedidos.
--    Solo si querés que las unidades vuelvan al stock. Para usarlo, sacá
--    los "--" del principio de las líneas de abajo y corrélo ANTES del paso 3.
--    (Los pedidos cancelados ya devolvieron su stock, por eso se saltean.)
-- UPDATE products p
-- SET stock_quantity = p.stock_quantity + x.qty
-- FROM (
--   SELECT (it->>'id')::int AS product_id, SUM((it->>'qty')::int) AS qty
--   FROM orders o, jsonb_array_elements(o.items) it
--   WHERE translate(lower(o.customer_name), 'áéíóú', 'aeiou') LIKE '%sebastian%vaquera%'
--     AND o.status <> 'cancelled'
--     AND (it->>'id') ~ '^\d+$' AND (it->>'qty') ~ '^\d+$'
--   GROUP BY 1
-- ) x
-- WHERE p.id = x.product_id;

-- 3) BORRAR
BEGIN;
DELETE FROM orders
WHERE translate(lower(customer_name), 'áéíóú', 'aeiou') LIKE '%sebastian%vaquera%';
COMMIT;

-- 4) Control: tiene que dar 0
SELECT COUNT(*) AS "Pedidos de Sebastian Vaquera que quedan"
FROM orders
WHERE translate(lower(customer_name), 'áéíóú', 'aeiou') LIKE '%sebastian%vaquera%';
