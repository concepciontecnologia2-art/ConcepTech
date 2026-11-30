-- ═══════════════════════════════════════════════════════════════════
-- 10 · SAPHIRUS — variedades (Aerosol: 73 · Textil mini: 25)
-- Mismo criterio que el 08: cada variedad queda como artículo del
-- proveedor Saphirus y aparece en la sección Saphirus para hacer el pedido.
--
--  • Nombre: "Saphirus Aerosol Lavanda", "Saphirus Textil Mini Lola", etc.
--  • Categoría "Saphirus", subcategorías "Aerosol" y "Textil mini".
--  • Stock 0, precio $0 y OCULTOS en la tienda web hasta que les cargues precio.
--  • NO duplica: si ya hay un aerosol (o textil mini) Saphirus de esa variedad
--    cargado con otro nombre (ej. "Aerosol Saphirus Coco Vai 250ml"), lo saltea.
--  • Se puede correr más de una vez sin problema.
--
-- Correr TODO junto en Neon (rama main). Al final muestra el resumen
-- y cuáles se saltearon porque ya existían.
-- ═══════════════════════════════════════════════════════════════════
DROP TABLE IF EXISTS saph10_var, saph10_resultado;

BEGIN;

CREATE TEMP TABLE saph10_var (tipo text, variedad text);
INSERT INTO saph10_var (tipo, variedad) VALUES
  ('Aerosol', 'Antitabaco'),
  ('Aerosol', 'Bouquet Floral'),
  ('Aerosol', 'Bamboo'),
  ('Aerosol', 'Breeze'),
  ('Aerosol', 'Citronella'),
  ('Aerosol', 'Clean Cotton'),
  ('Aerosol', 'Duvet'),
  ('Aerosol', 'Flores Blancas'),
  ('Aerosol', 'Jazmín'),
  ('Aerosol', 'Lavanda'),
  ('Aerosol', 'Lavanda y Té Verde'),
  ('Aerosol', 'Lola'),
  ('Aerosol', 'Magnolia y Fresias'),
  ('Aerosol', 'Palo Santo'),
  ('Aerosol', 'Peonías y Cedro'),
  ('Aerosol', 'Rocío'),
  ('Aerosol', 'Rosas'),
  ('Aerosol', 'Tilo'),
  ('Aerosol', 'Vainilla'),
  ('Aerosol', 'Violetas'),
  ('Aerosol', 'Apple'),
  ('Aerosol', 'Bubblegum'),
  ('Aerosol', 'Coco Maracuya'),
  ('Aerosol', 'Coco Vai'),
  ('Aerosol', 'Damasco'),
  ('Aerosol', 'Frutilla'),
  ('Aerosol', 'Guaraná'),
  ('Aerosol', 'Hawai'),
  ('Aerosol', 'Mango'),
  ('Aerosol', 'Maracuya'),
  ('Aerosol', 'Melón'),
  ('Aerosol', 'Mix Tropical'),
  ('Aerosol', 'Papaya'),
  ('Aerosol', 'Pitanga'),
  ('Aerosol', 'Sandía Pepino'),
  ('Aerosol', 'Tropical'),
  ('Aerosol', 'Uva'),
  ('Aerosol', 'Bergamota y Naranja'),
  ('Aerosol', 'Citrus'),
  ('Aerosol', 'Limón'),
  ('Aerosol', 'Linah'),
  ('Aerosol', 'Miel y Limón'),
  ('Aerosol', 'Verbena'),
  ('Aerosol', 'Limón Dulce y Vainilla'),
  ('Aerosol', 'Marino'),
  ('Aerosol', 'Fantasía'),
  ('Aerosol', 'Green'),
  ('Aerosol', 'Manzana Canela'),
  ('Aerosol', 'Vainilla Tonka'),
  ('Aerosol', 'Oriente'),
  ('Aerosol', 'Atlantis'),
  ('Aerosol', 'Bebe'),
  ('Aerosol', 'Blossom Rouge'),
  ('Aerosol', 'Capri Summer'),
  ('Aerosol', 'Celestial Wings'),
  ('Aerosol', 'Cony'),
  ('Aerosol', 'Cristobal'),
  ('Aerosol', 'Daniel'),
  ('Aerosol', 'Etiqueta'),
  ('Aerosol', 'Golden Lady'),
  ('Aerosol', 'Golden Lord'),
  ('Aerosol', 'Gossip King'),
  ('Aerosol', 'Heaven and Hell'),
  ('Aerosol', 'Indiana'),
  ('Aerosol', 'Last Shot'),
  ('Aerosol', 'Life in Petals'),
  ('Aerosol', 'Mery'),
  ('Aerosol', 'Patio'),
  ('Aerosol', 'Paula'),
  ('Aerosol', 'Soft Love'),
  ('Aerosol', 'Sunset Fire'),
  ('Aerosol', 'Tokio'),
  ('Aerosol', 'Velocity'),
  ('Textil mini', 'Antitabaco'),
  ('Textil mini', 'Bamboo'),
  ('Textil mini', 'Flores Blancas'),
  ('Textil mini', 'Lavanda'),
  ('Textil mini', 'Lola'),
  ('Textil mini', 'Rocío'),
  ('Textil mini', 'Vainilla'),
  ('Textil mini', 'Bubblegum'),
  ('Textil mini', 'Coco Vai'),
  ('Textil mini', 'Hawai'),
  ('Textil mini', 'Uva'),
  ('Textil mini', 'Limón'),
  ('Textil mini', 'Linah'),
  ('Textil mini', 'Marino'),
  ('Textil mini', 'Atlantis'),
  ('Textil mini', 'Bebe'),
  ('Textil mini', 'Blossom Rouge'),
  ('Textil mini', 'Celestial Wings'),
  ('Textil mini', 'Cony'),
  ('Textil mini', 'Golden Lord'),
  ('Textil mini', 'Last Shot'),
  ('Textil mini', 'Life in Petals'),
  ('Textil mini', 'Paula'),
  ('Textil mini', 'Mery'),
  ('Textil mini', 'Soft Love');

-- Texto "limpio" para comparar: minúsculas, sin acentos, sin espacios de más
CREATE OR REPLACE FUNCTION pg_temp.limpio(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT btrim(regexp_replace(lower(translate(t, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '\s+', ' ', 'g'))
$f$;
-- La variedad dentro del nombre: saca "saphirus", el tipo y tamaños ("250ml", "x 60 cc"…)
CREATE OR REPLACE FUNCTION pg_temp.variedad_de(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT btrim(regexp_replace(regexp_replace(
           regexp_replace(pg_temp.limpio(t), '\m(saphirus|aerosol|aerosoles|textil|textiles|mini|perfume|aromatizante|de|ambiente|ambientes)\M', ' ', 'g'),
           '\m(x\s*)?\d+\s*(ml|cc|gr|g)?\M', ' ', 'g'), '\s+', ' ', 'g'))
$f$;

-- 1) Proveedor, categoría y subcategorías (si faltan)
INSERT INTO suppliers (name, active)
SELECT 'SAPHIRUS', TRUE
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name ILIKE '%saphirus%');

INSERT INTO categories (name, slug, icon, sort_order)
SELECT 'Saphirus', 'saphirus', '🌸', COALESCE((SELECT MAX(sort_order) FROM categories), 0) + 1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus');

INSERT INTO subcategories (name, slug, category_id, sort_order)
SELECT s.name, s.slug, c.id, s.ord
FROM (VALUES ('Aerosol','aerosol',3), ('Textil mini','textil-mini',4)) AS s(name, slug, ord)
CROSS JOIN LATERAL (SELECT id FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus' ORDER BY id LIMIT 1) c
ON CONFLICT (slug, category_id) DO NOTHING;

-- 2) ¿Cuáles ya existen? (mismo tipo + misma variedad, aunque el nombre esté escrito distinto)
CREATE TEMP TABLE saph10_resultado AS
SELECT v.tipo, v.variedad,
       'Saphirus ' || CASE v.tipo WHEN 'Aerosol' THEN 'Aerosol' ELSE 'Textil Mini' END || ' ' || v.variedad AS nombre,
       (SELECT p.name FROM products p
         WHERE (p.name ILIKE '%saphirus%' OR p.supplier_id IN (SELECT id FROM suppliers WHERE name ILIKE '%saphirus%'))
           AND CASE v.tipo
                 WHEN 'Aerosol' THEN pg_temp.limpio(p.name) LIKE '%aerosol%'
                 ELSE pg_temp.limpio(p.name) LIKE '%textil%' AND pg_temp.limpio(p.name) LIKE '%mini%'
               END
           AND pg_temp.variedad_de(p.name) = pg_temp.variedad_de(v.variedad)
         ORDER BY p.id LIMIT 1) AS ya_existe_como
FROM saph10_var v;

-- 3) Cargar los que faltan
INSERT INTO products (name, category_id, subcategory_id, supplier_id,
                      price_retail, price_wholesale, stock_quantity, stock_level,
                      available, min_stock)
SELECT r.nombre, cat.id, sub.id, sup.id,
       0, 0, 0, 'bajo',
       FALSE, 0
FROM saph10_resultado r
CROSS JOIN LATERAL (SELECT id FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus' ORDER BY id LIMIT 1) cat
CROSS JOIN LATERAL (SELECT id FROM suppliers WHERE name ILIKE '%saphirus%' ORDER BY active DESC, id LIMIT 1) sup
LEFT JOIN subcategories sub ON sub.category_id = cat.id
                           AND sub.slug = CASE r.tipo WHEN 'Aerosol' THEN 'aerosol' ELSE 'textil-mini' END
WHERE r.ya_existe_como IS NULL;

COMMIT;

-- 4) Resumen: cuántos se cargaron y cuáles se saltearon porque ya estaban
SELECT tipo                                            AS "Tipo",
       COUNT(*) FILTER (WHERE ya_existe_como IS NULL)  AS "Cargados ahora",
       COUNT(*) FILTER (WHERE ya_existe_como IS NOT NULL) AS "Ya estaban",
       COALESCE(string_agg(ya_existe_como, ' · ' ORDER BY ya_existe_como)
                FILTER (WHERE ya_existe_como IS NOT NULL), '—') AS "Salteados (ya cargados como)"
FROM saph10_resultado
GROUP BY tipo ORDER BY tipo;
