-- ═══════════════════════════════════════════════════════════════════
-- 11 · SAPHIRUS — más variedades
--   Home Spray: 20 · Aceite esencial: 14 · Shiny multisuperficies: 11
--   Botella para auto ámbar: 6 · Otros (Ruta 66, Polo…): 8
-- Mismo criterio que el 08 y el 10: quedan como artículos del proveedor
-- Saphirus y aparecen en la sección Saphirus para hacer el pedido.
--
--  • Nombres: "Saphirus Home Spray Breeze", "Saphirus Aceite Esencial Mirra",
--    "Saphirus Shiny Multisuperficies Bebé", "Saphirus Auto Ámbar Sport", "Saphirus Ruta 66".
--  • Categoría "Saphirus" con una subcategoría por tipo.
--  • Stock 0, precio $0 y OCULTOS en la tienda web hasta que les cargues precio.
--  • NO duplica: si ya hay uno del mismo tipo y variedad cargado con otro
--    nombre (ej. "HOME SPRAY SAPHIRUS BREEZE 250ML"), lo saltea.
--  • Se puede correr más de una vez sin problema.
--
-- Correr TODO junto en Neon (rama main). Al final muestra el resumen
-- y cuáles se saltearon porque ya existían.
-- ═══════════════════════════════════════════════════════════════════
DROP TABLE IF EXISTS saph11_var, saph11_tipos, saph11_resultado;

BEGIN;

-- Tipos: clave, cómo empieza el nombre, subcategoría, y palabras que tiene que tener
-- un artículo existente para considerarlo "del mismo tipo"
CREATE TEMP TABLE saph11_tipos (clave text, prefijo text, sub_nombre text, sub_slug text, orden int, palabras text[]);
INSERT INTO saph11_tipos VALUES
  ('home',   'Saphirus Home Spray',             'Home spray',             'home-spray',             5, ARRAY['home','spray']),
  ('aceite', 'Saphirus Aceite Esencial',        'Aceite esencial',        'aceite-esencial',        6, ARRAY['aceite']),
  ('shiny',  'Saphirus Shiny Multisuperficies', 'Shiny multisuperficies', 'shiny-multisuperficies', 7, ARRAY['shiny']),
  ('ambar',  'Saphirus Auto Ámbar',             'Botella para auto ámbar','botella-auto-ambar',     8, ARRAY['ambar']),
  ('otros',  'Saphirus',                        'Otros',                  'otros',                  9, ARRAY[]::text[]);

CREATE TEMP TABLE saph11_var (clave text, variedad text);
INSERT INTO saph11_var (clave, variedad) VALUES
  ('home', 'Amapola y Cerezo'),
  ('home', 'Breeze'),
  ('home', 'Clean Cotton'),
  ('home', 'Flor de Loto'),
  ('home', 'Lino y Peonías'),
  ('home', 'Sweet Flower'),
  ('home', 'Arándano y Canela'),
  ('home', 'Coco Maracuya'),
  ('home', 'Frambuesa y Rosa'),
  ('home', 'Mango y Ananá'),
  ('home', 'Mix Tropical'),
  ('home', 'Sandía Pepino'),
  ('home', 'Uvas y Arándanos'),
  ('home', 'Citric Wood'),
  ('home', 'Lima Limón'),
  ('home', 'Pomelo y Menta'),
  ('home', 'Clementina y Flores Blancas'),
  ('home', 'Fresias y Bergamotas'),
  ('home', 'Fancy Dreams'),
  ('home', 'Mountain Water'),
  ('otros', 'Ruta 66'),
  ('otros', 'Frutos Rojos'),
  ('otros', 'Tropical'),
  ('otros', 'Tutti Frutti'),
  ('otros', 'Cítrico'),
  ('otros', 'Naranja Frutilla'),
  ('otros', 'Polo'),
  ('otros', 'Marino'),
  ('aceite', 'Bamboo'),
  ('aceite', 'Cedro'),
  ('aceite', 'Eucaliptus'),
  ('aceite', 'Flores Blancas'),
  ('aceite', 'Lavanda'),
  ('aceite', 'Menta'),
  ('aceite', 'Palo Santo'),
  ('aceite', 'Ruda y Romero'),
  ('aceite', 'Limón'),
  ('aceite', 'Linah'),
  ('aceite', 'Incienso'),
  ('aceite', 'Mirra'),
  ('aceite', 'Patchouli'),
  ('aceite', 'Sándalo'),
  ('shiny', 'Frutos Rojos'),
  ('shiny', 'Mix Cítrico'),
  ('shiny', 'Lavanda'),
  ('shiny', 'Triunfo Oceánico'),
  ('shiny', 'Flores Delicadas'),
  ('shiny', 'Dulzura Intensa'),
  ('shiny', 'Frutos del Sol'),
  ('shiny', 'Bamboo'),
  ('shiny', 'Bebe'),
  ('shiny', 'Marino'),
  ('shiny', 'Pétalos Florales'),
  ('ambar', 'Sport'),
  ('ambar', 'Gardenias y Flores Blancas'),
  ('ambar', 'Estallido Frutal'),
  ('ambar', 'Glitter Bot'),
  ('ambar', 'Atlantis'),
  ('ambar', 'Limón Dulce');

-- Texto "limpio" para comparar: minúsculas, sin acentos, sin espacios de más
CREATE OR REPLACE FUNCTION pg_temp.limpio(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT btrim(regexp_replace(lower(translate(t, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '\s+', ' ', 'g'))
$f$;
-- La variedad dentro del nombre: saca "saphirus", el tipo de producto y tamaños ("250ml", "x 60 cc"…)
CREATE OR REPLACE FUNCTION pg_temp.variedad_de(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT btrim(regexp_replace(regexp_replace(
           regexp_replace(pg_temp.limpio(t),
             '\m(saphirus|home|spray|aceite|aceites|esencial|esenciales|escencial|shiny|liquido|multisuperficie|multisuperficies|botella|para|auto|ambar|aromatizante|de|del)\M', ' ', 'g'),
           '\m(x\s*)?\d+\s*(ml|cc|gr|g)\M', ' ', 'g'), '\s+', ' ', 'g'))
$f$;

-- 1) Proveedor, categoría y subcategorías (si faltan)
INSERT INTO suppliers (name, active)
SELECT 'SAPHIRUS', TRUE
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name ILIKE '%saphirus%');

INSERT INTO categories (name, slug, icon, sort_order)
SELECT 'Saphirus', 'saphirus', '🌸', COALESCE((SELECT MAX(sort_order) FROM categories), 0) + 1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus');

INSERT INTO subcategories (name, slug, category_id, sort_order)
SELECT t.sub_nombre, t.sub_slug, c.id, t.orden
FROM saph11_tipos t
CROSS JOIN LATERAL (SELECT id FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus' ORDER BY id LIMIT 1) c
ON CONFLICT (slug, category_id) DO NOTHING;

-- 2) ¿Cuáles ya existen? (mismo tipo + misma variedad, aunque el nombre esté escrito distinto)
CREATE TEMP TABLE saph11_resultado AS
SELECT t.sub_nombre AS tipo, t.sub_slug, v.variedad, t.prefijo || ' ' || v.variedad AS nombre,
       (SELECT p.name FROM products p
         WHERE (p.name ILIKE '%saphirus%' OR p.supplier_id IN (SELECT id FROM suppliers WHERE name ILIKE '%saphirus%'))
           AND CASE WHEN t.clave = 'otros'
                    -- "Otros" no tiene palabra de tipo: tiene que coincidir el nombre completo
                    THEN pg_temp.limpio(p.name) = pg_temp.limpio(t.prefijo || ' ' || v.variedad)
                    ELSE (SELECT bool_and(pg_temp.limpio(p.name) LIKE '%' || w || '%') FROM unnest(t.palabras) w)
                         AND pg_temp.variedad_de(p.name) = pg_temp.variedad_de(v.variedad)
               END
         ORDER BY p.id LIMIT 1) AS ya_existe_como
FROM saph11_var v JOIN saph11_tipos t USING (clave);

-- 3) Cargar los que faltan
INSERT INTO products (name, category_id, subcategory_id, supplier_id,
                      price_retail, price_wholesale, stock_quantity, stock_level,
                      available, min_stock)
SELECT r.nombre, cat.id, sub.id, sup.id,
       0, 0, 0, 'bajo',
       FALSE, 0
FROM saph11_resultado r
CROSS JOIN LATERAL (SELECT id FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus' ORDER BY id LIMIT 1) cat
CROSS JOIN LATERAL (SELECT id FROM suppliers WHERE name ILIKE '%saphirus%' ORDER BY active DESC, id LIMIT 1) sup
LEFT JOIN subcategories sub ON sub.category_id = cat.id AND sub.slug = r.sub_slug
WHERE r.ya_existe_como IS NULL;

COMMIT;

-- 4) Resumen: cuántos se cargaron y cuáles se saltearon porque ya estaban
SELECT tipo                                               AS "Tipo",
       COUNT(*) FILTER (WHERE ya_existe_como IS NULL)     AS "Cargados ahora",
       COUNT(*) FILTER (WHERE ya_existe_como IS NOT NULL) AS "Ya estaban",
       COALESCE(string_agg(ya_existe_como, ' · ' ORDER BY ya_existe_como)
                FILTER (WHERE ya_existe_como IS NOT NULL), '—') AS "Salteados (ya cargados como)"
FROM saph11_resultado
GROUP BY tipo ORDER BY MIN(sub_slug) = 'otros', tipo;
