import { pool } from '../db/pool';

export interface ActorInfo {
  userId: number;
  role: 'admin' | 'staff';
}

export class DomainError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}

export async function checkInItem(
  actor: ActorInfo,
  input: {
    sku: string;
    name?: string;
    unit?: string;
    rackId?: number;
    quantity: number;
    note?: string;
  }
) {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new DomainError(400, 'Jumlah check-in harus bilangan bulat lebih dari 0.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query(
      'SELECT id, sku, name, unit, quantity, rack_id FROM items WHERE sku = $1 FOR UPDATE',
      [input.sku.trim()]
    );

    let itemId: number;
    let qtyBefore = 0;
    let qtyAfter = input.quantity;

    if (existingRes.rowCount && existingRes.rowCount > 0) {
      const existing = existingRes.rows[0];
      itemId = existing.id;
      qtyBefore = existing.quantity;
      qtyAfter = qtyBefore + input.quantity;

      await client.query(
        'UPDATE items SET quantity = $1, updated_by = $2, updated_at = NOW() WHERE id = $3',
        [qtyAfter, actor.userId, itemId]
      );
    } else {
      if (!input.name || !input.unit || !input.rackId) {
        throw new DomainError(400, 'Barang baru memerlukan name, unit, dan rackId.');
      }

      const rackRes = await client.query(
        'SELECT id, is_active FROM racks WHERE id = $1',
        [input.rackId]
      );
      if (rackRes.rowCount === 0 || !rackRes.rows[0].is_active) {
        throw new DomainError(400, 'Rak tidak ditemukan atau sedang nonaktif.');
      }

      const insertRes = await client.query(
        `INSERT INTO items (sku, name, unit, quantity, rack_id, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [input.sku.trim(), input.name.trim(), input.unit.trim(), input.quantity, input.rackId, actor.userId]
      );
      itemId = insertRes.rows[0].id;
    }

    await client.query(
      `INSERT INTO stock_movements (
        item_id, actor_id, actor_role, movement_type,
        quantity_delta, quantity_before, quantity_after, note
      ) VALUES ($1, $2, $3, 'CHECK_IN', $4, $5, $6, $7)`,
      [itemId, actor.userId, actor.role, input.quantity, qtyBefore, qtyAfter, input.note || null]
    );

    await client.query('COMMIT');
    return { itemId, quantityBefore: qtyBefore, quantityAfter: qtyAfter };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function checkOutItem(
  actor: ActorInfo,
  input: { itemId: number; quantity: number; note?: string }
) {
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
    throw new DomainError(400, 'Jumlah check-out harus bilangan bulat lebih dari 0.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const itemRes = await client.query(
      'SELECT id, quantity FROM items WHERE id = $1 FOR UPDATE',
      [input.itemId]
    );

    if (itemRes.rowCount === 0) {
      throw new DomainError(404, 'Barang tidak ditemukan.');
    }

    const qtyBefore: number = itemRes.rows[0].quantity;
    if (qtyBefore < input.quantity) {
      throw new DomainError(409, `Stok tidak mencukupi. Tersedia: ${qtyBefore}, diminta: ${input.quantity}.`);
    }

    // Jika habis, quantity menjadi 0 dan baris items tetap dipertahankan
    const qtyAfter = qtyBefore - input.quantity;

    await client.query(
      'UPDATE items SET quantity = $1, updated_by = $2, updated_at = NOW() WHERE id = $3',
      [qtyAfter, actor.userId, input.itemId]
    );

    await client.query(
      `INSERT INTO stock_movements (
        item_id, actor_id, actor_role, movement_type,
        quantity_delta, quantity_before, quantity_after, note
      ) VALUES ($1, $2, $3, 'CHECK_OUT', $4, $5, $6, $7)`,
      [input.itemId, actor.userId, actor.role, -input.quantity, qtyBefore, qtyAfter, input.note || null]
    );

    await client.query('COMMIT');
    return { itemId: input.itemId, quantityBefore: qtyBefore, quantityAfter: qtyAfter };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function updateItemDetails(
  actor: ActorInfo,
  itemId: number,
  input: { name?: string; unit?: string; rackId?: number; note?: string }
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const itemRes = await client.query(
      'SELECT id, name, unit, quantity, rack_id FROM items WHERE id = $1 FOR UPDATE',
      [itemId]
    );
    if (itemRes.rowCount === 0) {
      throw new DomainError(404, 'Barang tidak ditemukan.');
    }

    const current = itemRes.rows[0];
    const nextName = input.name?.trim() || current.name;
    const nextUnit = input.unit?.trim() || current.unit;
    const nextRackId = input.rackId ?? current.rack_id;

    if (input.rackId !== undefined) {
      const rackRes = await client.query('SELECT id, is_active FROM racks WHERE id = $1', [input.rackId]);
      if (rackRes.rowCount === 0 || !rackRes.rows[0].is_active) {
        throw new DomainError(400, 'Rak tujuan tidak ditemukan atau sedang nonaktif.');
      }
    }

    await client.query(
      `UPDATE items
       SET name = $1, unit = $2, rack_id = $3, updated_by = $4, updated_at = NOW()
       WHERE id = $5`,
      [nextName, nextUnit, nextRackId, actor.userId, itemId]
    );

    await client.query(
      `INSERT INTO stock_movements (
        item_id, actor_id, actor_role, movement_type,
        quantity_delta, quantity_before, quantity_after, note
      ) VALUES ($1, $2, $3, 'UPDATE', 0, $4, $4, $5)`,
      [itemId, actor.userId, actor.role, current.quantity, input.note || 'Pembaruan detail barang']
    );

    await client.query('COMMIT');
    return { itemId, name: nextName, unit: nextUnit, rackId: nextRackId, quantity: current.quantity };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
