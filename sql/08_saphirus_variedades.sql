-- ═══════════════════════════════════════════════════════════════════
-- 08 · SAPHIRUS — variedades (Textil: 90 · Difusor varilla: 61)
-- Carga cada variedad como artículo del proveedor Saphirus, para que
-- aparezcan en Proveedores → Pedido Saphirus.
--
--  • Nombre: "Saphirus Textil Green Eden", "Saphirus Difusor Varilla Mango", etc.
--  • Categoría "Saphirus" (si ya hay una con "Saphirus" en el nombre, usa esa),
--    con las subcategorías "Textil" y "Difusor varilla".
--  • Proveedor: el que tenga "Saphirus" en el nombre (si no hay, lo crea).
--  • Stock 0, precio $0 y OCULTOS en la tienda web hasta que les cargues precio.
--  • Si una variedad ya está cargada con el mismo nombre, NO la duplica.
--  • Se puede correr más de una vez sin problema.
--
-- Correr TODO junto en Neon (rama main). Al final muestra el resumen.
-- ═══════════════════════════════════════════════════════════════════
BEGIN;

CREATE TEMP TABLE saph_var (tipo text, variedad text) ON COMMIT DROP;
INSERT INTO saph_var (tipo, variedad) VALUES
  ('Textil', 'Green Eden'),
  ('Textil', 'Deep Desert'),
  ('Textil', 'Life in Petals'),
  ('Textil', 'Glitter Bot'),
  ('Textil', 'Atlantis Blue'),
  ('Textil', 'Dark Night'),
  ('Textil', 'Jade Horse'),
  ('Textil', 'Suit Yourself'),
  ('Textil', 'Night Empire'),
  ('Textil', 'Soft Love'),
  ('Textil', 'Last Shot'),
  ('Textil', 'Atlantis'),
  ('Textil', 'Celestial Wings'),
  ('Textil', 'Shadow Storm'),
  ('Textil', 'Velocity'),
  ('Textil', 'Gossip Princess'),
  ('Textil', 'Sailor Man'),
  ('Textil', 'Golden Lady'),
  ('Textil', 'Celebrity Shoe'),
  ('Textil', 'Sunset Fire'),
  ('Textil', 'Nocturnal Shadow'),
  ('Textil', 'Due Fusion'),
  ('Textil', 'Cristal Eden'),
  ('Textil', 'Silver Bot'),
  ('Textil', 'Red Vainilla'),
  ('Textil', 'Blossom Rouge'),
  ('Textil', 'Capri Summer'),
  ('Textil', 'Heaven and Hell'),
  ('Textil', 'Snake Roses'),
  ('Textil', 'Golden Lord'),
  ('Textil', 'Gossip King'),
  ('Textil', 'Pistacho Caramel'),
  ('Textil', 'Erba'),
  ('Textil', 'Breeze'),
  ('Textil', 'Bergamota y Cedro'),
  ('Textil', 'Peonias y Cedro'),
  ('Textil', 'Fresias y Bergamota'),
  ('Textil', 'Petalos de Orquídeas'),
  ('Textil', 'Flores Silvestres'),
  ('Textil', 'Sándalo y Violetas'),
  ('Textil', 'Limón'),
  ('Textil', 'Uva'),
  ('Textil', 'Flores Blancas'),
  ('Textil', 'Vainilla'),
  ('Textil', 'Lavanda'),
  ('Textil', 'Tropical'),
  ('Textil', 'Coco Vai'),
  ('Textil', 'Lola'),
  ('Textil', 'Hawai'),
  ('Textil', 'Papaya'),
  ('Textil', 'Linah'),
  ('Textil', 'Bebe'),
  ('Textil', 'Bamboo'),
  ('Textil', 'Green'),
  ('Textil', 'Jazmin'),
  ('Textil', 'Duvet'),
  ('Textil', 'Mery'),
  ('Textil', 'Maracuya'),
  ('Textil', 'Verbena'),
  ('Textil', 'Magnolia y Fresias'),
  ('Textil', 'Frutos Patagonicos'),
  ('Textil', 'Frutilla'),
  ('Textil', 'Teakwood'),
  ('Textil', 'Cereza Malbec'),
  ('Textil', 'Antitabaco'),
  ('Textil', 'Palace'),
  ('Textil', 'Limon Dulce y Vainilla'),
  ('Textil', 'New York'),
  ('Textil', 'Lucy'),
  ('Textil', 'Marino'),
  ('Textil', 'Oriente'),
  ('Textil', 'Naranja Pimienta'),
  ('Textil', 'Lilas'),
  ('Textil', 'Cristobal'),
  ('Textil', 'Pitanga'),
  ('Textil', 'Paula'),
  ('Textil', 'Apple'),
  ('Textil', 'Man'),
  ('Textil', 'Tokio'),
  ('Textil', 'Daniel'),
  ('Textil', 'Guaraná'),
  ('Textil', 'Patio'),
  ('Textil', 'Etiqueta'),
  ('Textil', 'Violeta'),
  ('Textil', 'Rosas'),
  ('Textil', 'Indiana'),
  ('Textil', 'Citrus'),
  ('Textil', 'Bubblegum'),
  ('Textil', 'Cony'),
  ('Textil', 'Rocio'),
  ('Difusor varilla', 'Cristal Eden'),
  ('Difusor varilla', 'Shadow Storm'),
  ('Difusor varilla', 'Life in Petals'),
  ('Difusor varilla', 'Soft Love'),
  ('Difusor varilla', 'Blossom Rouge'),
  ('Difusor varilla', 'Sandia Pepino'),
  ('Difusor varilla', 'Cookies Cream'),
  ('Difusor varilla', 'Bergamota y Cedro'),
  ('Difusor varilla', 'Lavanda Vainilla'),
  ('Difusor varilla', 'Petalos de Orquídeas'),
  ('Difusor varilla', 'Lima Limón'),
  ('Difusor varilla', 'Melocoton Blanco'),
  ('Difusor varilla', 'Clean Cotton'),
  ('Difusor varilla', 'Mango'),
  ('Difusor varilla', 'Coco Maracuya'),
  ('Difusor varilla', 'Frutos Patagonicos'),
  ('Difusor varilla', 'Fresias y Bergamotas'),
  ('Difusor varilla', 'Vainilla Tonka'),
  ('Difusor varilla', 'Lavanda y Te Verde'),
  ('Difusor varilla', 'Pera y Durazno'),
  ('Difusor varilla', 'Limón Dulce y Vainilla'),
  ('Difusor varilla', 'Palo Santo'),
  ('Difusor varilla', 'Cristobal'),
  ('Difusor varilla', 'Paula'),
  ('Difusor varilla', 'Mery'),
  ('Difusor varilla', 'Rocio'),
  ('Difusor varilla', 'Magnolia y Fresias'),
  ('Difusor varilla', 'Maracuya'),
  ('Difusor varilla', 'Indiana'),
  ('Difusor varilla', 'Apple'),
  ('Difusor varilla', 'Miel y Limón'),
  ('Difusor varilla', 'Melon'),
  ('Difusor varilla', 'Citronella'),
  ('Difusor varilla', 'Marino'),
  ('Difusor varilla', 'Manzana Canela'),
  ('Difusor varilla', 'Violeta'),
  ('Difusor varilla', 'Tokio'),
  ('Difusor varilla', 'Damasco'),
  ('Difusor varilla', 'Lola'),
  ('Difusor varilla', 'Bubblegum'),
  ('Difusor varilla', 'Guarana'),
  ('Difusor varilla', 'Bebe'),
  ('Difusor varilla', 'Papaya'),
  ('Difusor varilla', 'Green'),
  ('Difusor varilla', 'Bamboo'),
  ('Difusor varilla', 'Verbena'),
  ('Difusor varilla', 'Patio'),
  ('Difusor varilla', 'Tropical'),
  ('Difusor varilla', 'Lavanda'),
  ('Difusor varilla', 'Vainilla'),
  ('Difusor varilla', 'Uva'),
  ('Difusor varilla', 'Oriente'),
  ('Difusor varilla', 'Linah'),
  ('Difusor varilla', 'Hawai'),
  ('Difusor varilla', 'Flores Blancas'),
  ('Difusor varilla', 'Cony'),
  ('Difusor varilla', 'Coco Vai'),
  ('Difusor varilla', 'Citrus'),
  ('Difusor varilla', 'Limón'),
  ('Difusor varilla', 'Adventure'),
  ('Difusor varilla', 'Wanted');

-- 1) Proveedor Saphirus (si no existe)
INSERT INTO suppliers (name, active)
SELECT 'SAPHIRUS', TRUE
WHERE NOT EXISTS (SELECT 1 FROM suppliers WHERE name ILIKE '%saphirus%');

-- 2) Categoría Saphirus (si no hay una con ese nombre)
INSERT INTO categories (name, slug, icon, sort_order)
SELECT 'Saphirus', 'saphirus', '🌸', COALESCE((SELECT MAX(sort_order) FROM categories), 0) + 1
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus');

-- 3) Subcategorías Textil y Difusor varilla
INSERT INTO subcategories (name, slug, category_id, sort_order)
SELECT s.name, s.slug, c.id, s.ord
FROM (VALUES ('Textil','textil',1), ('Difusor varilla','difusor-varilla',2)) AS s(name, slug, ord)
CROSS JOIN LATERAL (SELECT id FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus' ORDER BY id LIMIT 1) c
ON CONFLICT (slug, category_id) DO NOTHING;

-- 4) Artículos (sin duplicar los que ya existen con el mismo nombre)
CREATE TEMP TABLE saph_nuevos ON COMMIT DROP AS
SELECT v.tipo, v.variedad,
       'Saphirus ' || CASE v.tipo WHEN 'Textil' THEN 'Textil' ELSE 'Difusor Varilla' END || ' ' || v.variedad AS nombre
FROM saph_var v;

CREATE TEMP TABLE saph_resultado ON COMMIT DROP AS
SELECT n.*,
       EXISTS (
         SELECT 1 FROM products p
         WHERE regexp_replace(lower(translate(p.name, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '\s+', ' ', 'g')
             = regexp_replace(lower(translate(n.nombre, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '\s+', ' ', 'g')
       ) AS ya_estaba
FROM saph_nuevos n;

INSERT INTO products (name, category_id, subcategory_id, supplier_id,
                      price_retail, price_wholesale, stock_quantity, stock_level,
                      available, min_stock)
SELECT r.nombre, cat.id, sub.id, sup.id,
       0, 0, 0, 'bajo',
       FALSE, 0
FROM saph_resultado r
CROSS JOIN LATERAL (SELECT id FROM categories WHERE name ILIKE '%saphirus%' OR slug = 'saphirus' ORDER BY id LIMIT 1) cat
CROSS JOIN LATERAL (SELECT id FROM suppliers WHERE name ILIKE '%saphirus%' ORDER BY active DESC, id LIMIT 1) sup
LEFT JOIN subcategories sub ON sub.category_id = cat.id
                           AND sub.slug = CASE r.tipo WHEN 'Textil' THEN 'textil' ELSE 'difusor-varilla' END
WHERE NOT r.ya_estaba;

COMMIT;

-- 5) Resumen (lo que quedó cargado en total)
SELECT CASE WHEN name ILIKE 'Saphirus Textil %' THEN 'Textil' ELSE 'Difusor varilla' END AS tipo,
       COUNT(*) AS articulos,
       COUNT(*) FILTER (WHERE price_retail = 0) AS sin_precio_todavia
FROM products
WHERE name ILIKE 'Saphirus Textil %' OR name ILIKE 'Saphirus Difusor Varilla %'
GROUP BY 1 ORDER BY 1 DESC;
