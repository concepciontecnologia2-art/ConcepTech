-- ═══════════════════════════════════════════════════════════════════
-- 16 · UNIR LOS 6 ARTÍCULOS DUPLICADOS
-- De cada par queda el artículo MÁS NUEVO (con su stock, precio, categoría
-- y foto) y se borra el más viejo. Todo lo que apuntaba al viejo (ventas,
-- movimientos de stock, fotos extra, compras, pedidos a proveedores) pasa
-- al que queda, así no se pierde historial.
--
--   Queda   Se borra  Artículo
--   1836  ← 1248      BATERIA XIAOMI REDMI 14C/POCO C75 BN5X        (stock 3)
--   1910  ← 1892      CONTROL UNIVERSAL SAMSUNG                     (stock 12)
--   2180  ← 1839      MODULO MOTOROLA E32 G22 MECANICO              (stock 20)
--   2412  ← 1388      MODULO SAMSUNG A04S A13 5G MECANICO           (stock 0, ver nota)
--   2442  ← 2042      MOUSE INALAMBRICO NETMAK M680                 (stock 6)
--   1939  ← 1894      PERFUME LATTAFA BADEE AL OUD FOR GLORY BLACK  (stock 1)
--
-- RECOMENDADO: antes, en Neon creá una rama de respaldo (Branches → Create branch).
-- Correr TODO junto en Neon (rama main). Se puede correr más de una vez:
-- si un artículo viejo ya no existe, lo saltea.
-- ═══════════════════════════════════════════════════════════════════
BEGIN;

CREATE TEMP TABLE unir (queda int, borra int) ON COMMIT DROP;
INSERT INTO unir VALUES (1836,1248), (1910,1892), (2180,1839), (2412,1388), (2442,2042), (1939,1894);
-- Solo los pares donde existen los dos artículos
DELETE FROM unir u WHERE NOT EXISTS (SELECT 1 FROM products WHERE id = u.queda)
                      OR NOT EXISTS (SELECT 1 FROM products WHERE id = u.borra);

-- Pasar el historial del viejo al que queda
UPDATE sale_items             t SET product_id = u.queda FROM unir u WHERE t.product_id = u.borra;
UPDATE stock_movements        t SET product_id = u.queda FROM unir u WHERE t.product_id = u.borra;
UPDATE product_images         t SET product_id = u.queda FROM unir u WHERE t.product_id = u.borra;
UPDATE purchase_invoice_items t SET product_id = u.queda FROM unir u WHERE t.product_id = u.borra;
UPDATE supplier_order_items   t SET product_id = u.queda FROM unir u WHERE t.product_id = u.borra;

-- Si al que queda le falta foto, código o costo, se los pasa el viejo
UPDATE products q SET
  image_url  = COALESCE(NULLIF(q.image_url,''), v.image_url),
  sku        = COALESCE(NULLIF(q.sku,''), v.sku),
  cost_price = COALESCE(NULLIF(q.cost_price,0), v.cost_price)
FROM unir u JOIN products v ON v.id = u.borra
WHERE q.id = u.queda;

-- Borrar los viejos
DELETE FROM products p USING unir u WHERE p.id = u.borra;

COMMIT;

-- Control: tienen que aparecer solo los 6 que quedan, uno por artículo
SELECT id AS "ID", name AS "Artículo", stock_quantity AS "Stock",
       price_retail AS "Minorista", available AS "Visible en tienda"
FROM products
WHERE id IN (1836,1910,2180,2412,2442,1939, 1248,1892,1839,1388,2042,1894)
ORDER BY name;
