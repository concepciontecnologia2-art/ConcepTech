-- ═══════════════════════════════════════════════════════════════════
-- 15 · REVISAR ARTÍCULOS DUPLICADOS  (solo consulta: NO cambia nada)
-- Correr TODO junto en Neon (rama main). Neon muestra un resultado por
-- consulta: 1) resumen, 2) duplicados por nombre, 3) duplicados por código.
--
-- "Nombre igual" ignora mayúsculas, tildes, espacios de más y signos
-- (puntos, guiones, barras…). Ej: "Cable USB-C 1m" = "CABLE USB C 1M".
-- ═══════════════════════════════════════════════════════════════════

-- Nombre "normalizado" para comparar
CREATE OR REPLACE FUNCTION pg_temp.norm(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT btrim(regexp_replace(regexp_replace(
           upper(translate(coalesce(t,''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')),
           '[^A-Z0-9]+', ' ', 'g'), '\s+', ' ', 'g'))
$f$;

-- 1) RESUMEN: cuántos grupos de duplicados hay de cada tipo
SELECT 'Mismo nombre' AS "Tipo", COUNT(*) AS "Grupos", COALESCE(SUM(n),0) AS "Artículos involucrados"
FROM (SELECT COUNT(*) n FROM products GROUP BY pg_temp.norm(name) HAVING COUNT(*) > 1) x
UNION ALL
SELECT 'Mismo código / SKU', COUNT(*), COALESCE(SUM(n),0)
FROM (SELECT COUNT(*) n FROM products WHERE NULLIF(btrim(sku),'') IS NOT NULL
      GROUP BY upper(btrim(sku)) HAVING COUNT(*) > 1) x;

-- 2) DETALLE — mismo nombre. Uno debajo del otro, para comparar.
--    "Ventas" = cuántas veces se vendió cada uno: conviene quedarse con el
--    que tiene ventas / stock / foto, y pasar el stock del otro antes de borrarlo.
SELECT d.grupo AS "Grupo", p.id AS "ID", p.name AS "Nombre", p.sku AS "Código",
       c.name AS "Categoría", p.stock_quantity AS "Stock",
       p.price_retail AS "Minorista", p.price_wholesale AS "Mayorista",
       (p.image_url IS NOT NULL AND p.image_url <> '') AS "Foto",
       p.available AS "Visible en tienda",
       (SELECT COUNT(*) FROM sale_items si WHERE si.product_id = p.id) AS "Ventas",
       p.created_at::date AS "Creado"
FROM products p
JOIN (SELECT pg_temp.norm(name) AS clave, DENSE_RANK() OVER (ORDER BY pg_temp.norm(name)) AS grupo
      FROM products GROUP BY pg_temp.norm(name) HAVING COUNT(*) > 1) d
  ON d.clave = pg_temp.norm(p.name)
LEFT JOIN categories c ON c.id = p.category_id
ORDER BY d.grupo, p.id;

-- 3) DETALLE — mismo código / SKU con distinto artículo
SELECT upper(btrim(p.sku)) AS "Código", p.id AS "ID", p.name AS "Nombre",
       p.stock_quantity AS "Stock", p.price_retail AS "Minorista"
FROM products p
WHERE upper(btrim(p.sku)) IN (SELECT upper(btrim(sku)) FROM products
                              WHERE NULLIF(btrim(sku),'') IS NOT NULL
                              GROUP BY 1 HAVING COUNT(*) > 1)
ORDER BY 1, p.id;
