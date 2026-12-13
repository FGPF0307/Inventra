INSERT INTO users (name, email, password_hash, role, is_active)
VALUES
    ('Admin Gudang', 'admin@inventra.local', 'bd411fc578a799238240622fa054e513bf8697bad0a7bc92505f0d5318e31b8d06ac2518503ff63e802330a6a797f3fa5cb4147f02b793781bc4701ec10f330e', 'admin', TRUE),
    ('Staff Operasional', 'staff@inventra.local', '0347f821c0342fcfcafff506d57956154832543074952ec1961defe45ec530469c49ab73a0d8447d9d519834264fd477a011369a9405ed3062c6d27b5204a9b6', 'staff', TRUE)
ON CONFLICT (email) DO NOTHING;

INSERT INTO racks (code, name, zone, is_active)
VALUES
    ('RK-A01', 'Rak Utama A1', 'Zona A', TRUE),
    ('RK-A02', 'Rak Utama A2', 'Zona A', TRUE),
    ('RK-B01', 'Rak Cadangan B1', 'Zona B', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO items (sku, name, unit, quantity, rack_id, updated_by)
SELECT 'BRG-001', 'Kardus Packing Ukuran L', 'pcs', 50, r.id, u.id
FROM racks r, users u
WHERE r.code = 'RK-A01' AND u.email = 'admin@inventra.local'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO items (sku, name, unit, quantity, rack_id, updated_by)
SELECT 'BRG-002', 'Bubble Wrap Roll 100m', 'roll', 0, r.id, u.id
FROM racks r, users u
WHERE r.code = 'RK-A02' AND u.email = 'admin@inventra.local'
ON CONFLICT (sku) DO NOTHING;

INSERT INTO stock_movements (
    item_id, actor_id, actor_role, movement_type,
    quantity_delta, quantity_before, quantity_after, note
)
SELECT i.id, u.id, u.role, 'CHECK_IN', 50, 0, 50, 'Stok awal saat setup gudang'
FROM items i, users u
WHERE i.sku = 'BRG-001' AND u.email = 'admin@inventra.local'
  AND NOT EXISTS (SELECT 1 FROM stock_movements sm WHERE sm.item_id = i.id);
