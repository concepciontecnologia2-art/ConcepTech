-- ═══════════════════════════════════════════════════════════════════
-- 05 · DATOS DE PRUEBA (proveedores y clientes ficticios)
-- ⚠ Correr SOLO en la rama "pruebas" de Neon, nunca en production.
-- Todos los nombres empiezan con "[Prueba]" para borrarlos fácil (ver abajo).
-- Para cambiar el número, reemplazá 5493865575938 en todo el archivo
-- (formato WhatsApp: 549 + característica sin 0 + número sin 15).
-- ═══════════════════════════════════════════════════════════════════
BEGIN;

-- 4 proveedores, todos con el mismo WhatsApp de prueba
INSERT INTO suppliers (name, contact_name, whatsapp, phone, notes) VALUES
  ('[Prueba] Distribuidora Norte', 'Carlos',  '5493865575938', NULL, 'Proveedor de prueba. Entrega martes y viernes.'),
  ('[Prueba] Importadora Gamer',   'Lucía',   '5493865575938', NULL, 'Proveedor de prueba. Pedido mínimo $50.000.'),
  ('[Prueba] Accesorios del NOA',  'Martín',  '5493865575938', NULL, 'Proveedor de prueba.'),
  ('[Prueba] Mayorista Tucumán',   'Sofía',   '5493865575938', NULL, 'Proveedor de prueba. Paga por transferencia.');

-- Reparte entre esos 4 proveedores los productos que todavía no tienen proveedor
-- (según la categoría, así cada uno queda con un rubro)
UPDATE products p
SET supplier_id = s.id
FROM (
  SELECT id, (ROW_NUMBER() OVER (ORDER BY id) - 1) AS n
  FROM suppliers WHERE name LIKE '[Prueba]%'
) s
WHERE p.supplier_id IS NULL
  AND (COALESCE(p.category_id, 0) % 4) = s.n;

-- Clientes de prueba (solo el primero con teléfono: el sistema no deja
-- dos clientes con el mismo número)
INSERT INTO customers (name, phone, dni_cuit, city, customer_type, notes) VALUES
  ('[Prueba] Juan Pérez',      '5493865575938', '30123456', 'Concepción', 'retail',    'Cliente de prueba'),
  ('[Prueba] María Gómez',     NULL,            '28987654', 'Aguilares',  'retail',    'Cliente de prueba'),
  ('[Prueba] Tecno Sur SRL',   NULL,            '30712345678', 'Monteros', 'wholesale', 'Cliente de prueba. Mayorista.'),
  ('[Prueba] Andrea Ávila',    NULL,            NULL,       'Concepción', 'retail',    'Cliente de prueba');

COMMIT;

-- Para ver cómo quedó:
SELECT s.name, s.whatsapp,
       COUNT(p.id)                                  AS productos,
       COUNT(p.id) FILTER (WHERE p.stock_quantity <= 2) AS para_pedir
FROM suppliers s LEFT JOIN products p ON p.supplier_id = s.id
WHERE s.name LIKE '[Prueba]%'
GROUP BY s.id ORDER BY s.name;

-- ───────────────────────────────────────────────────────────────────
-- PARA BORRAR TODO LO DE PRUEBA (cuando ya no lo necesites):
--   BEGIN;
--   UPDATE products SET supplier_id = NULL
--     WHERE supplier_id IN (SELECT id FROM suppliers WHERE name LIKE '[Prueba]%');
--   DELETE FROM supplier_orders WHERE supplier_id IN (SELECT id FROM suppliers WHERE name LIKE '[Prueba]%');
--   DELETE FROM suppliers WHERE name LIKE '[Prueba]%';
--   UPDATE sales SET customer_id = NULL WHERE customer_id IN (SELECT id FROM customers WHERE name LIKE '[Prueba]%');
--   DELETE FROM customers WHERE name LIKE '[Prueba]%';
--   COMMIT;
-- ───────────────────────────────────────────────────────────────────
