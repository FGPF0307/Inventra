import { Router } from 'express';
import { pool } from '../db/pool';
import { requireAuth, requireRole } from '../middleware/auth';
import { hashPassword, signToken, verifyPassword } from '../utils/security';
import { checkInItem, checkOutItem, DomainError, updateItemDetails } from '../services/inventoryService';

export const apiRouter = Router();

// --- AUTH ---
apiRouter.post('/auth/login', async (req, res, next) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ message: 'Email dan password wajib diisi.' });
      return;
    }

    const result = await pool.query(
      'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = $1',
      [email.trim().toLowerCase()]
    );

    if (result.rowCount === 0 || !result.rows[0].is_active) {
      res.status(401).json({ message: 'Kredensial tidak valid atau akun nonaktif.' });
      return;
    }

    const user = result.rows[0];
    if (!verifyPassword(password, user.password_hash)) {
      res.status(401).json({ message: 'Kredensial tidak valid.' });
      return;
    }

    const token = signToken({ userId: user.id, email: user.email, role: user.role });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    next(err);
  }
});

// --- RACKS ---
apiRouter.get('/racks', requireAuth, async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT id, code, name, zone, is_active FROM racks ORDER BY code ASC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/racks', requireAuth, requireRole(['admin']), async (req, res, next) => {
  try {
    const { code, name, zone } = req.body as { code?: string; name?: string; zone?: string };
    if (!code || !name) {
      res.status(400).json({ message: 'Kode dan nama rak wajib diisi.' });
      return;
    }
    const result = await pool.query(
      'INSERT INTO racks (code, name, zone) VALUES ($1, $2, $3) RETURNING id, code, name, zone, is_active',
      [code.trim().toUpperCase(), name.trim(), zone?.trim() || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/racks/:id', requireAuth, requireRole(['admin']), async (req, res, next) => {
  try {
    const rackId = Number(req.params.id);
    const { name, zone, isActive } = req.body as { name?: string; zone?: string; isActive?: boolean };
    const result = await pool.query(
      `UPDATE racks
       SET name = COALESCE($1, name),
           zone = COALESCE($2, zone),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING id, code, name, zone, is_active`,
      [name?.trim() || null, zone?.trim() || null, typeof isActive === 'boolean' ? isActive : null, rackId]
    );
    if (result.rowCount === 0) {
      res.status(404).json({ message: 'Rak tidak ditemukan.' });
      return;
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// --- ITEMS & MOVEMENTS ---
apiRouter.get('/items', requireAuth, async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT i.id, i.sku, i.name, i.unit, i.quantity, i.rack_id,
              r.code AS rack_code, r.name AS rack_name, i.updated_at
       FROM items i
       JOIN racks r ON r.id = i.rack_id
       ORDER BY i.id ASC`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/items/check-in', requireAuth, async (req, res, next) => {
  try {
    const data = await checkInItem(req.user!, req.body);
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/items/check-out', requireAuth, async (req, res, next) => {
  try {
    const data = await checkOutItem(req.user!, req.body);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.patch('/items/:id', requireAuth, async (req, res, next) => {
  try {
    const data = await updateItemDetails(req.user!, Number(req.params.id), req.body);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

apiRouter.get('/movements', requireAuth, async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT sm.id, i.sku, i.name AS item_name, sm.movement_type,
              sm.quantity_delta, sm.quantity_before, sm.quantity_after,
              sm.actor_role, u.name AS actor_name, sm.note, sm.created_at
       FROM stock_movements sm
       JOIN items i ON i.id = sm.item_id
       LEFT JOIN users u ON u.id = sm.actor_id
       ORDER BY sm.created_at DESC, sm.id DESC
       LIMIT 100`
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// --- USERS (ADMIN ONLY) ---
apiRouter.get('/users', requireAuth, requireRole(['admin']), async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT id, name, email, role, is_active, created_at FROM users ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

apiRouter.post('/users', requireAuth, requireRole(['admin']), async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body as {
      name?: string;
      email?: string;
      password?: string;
      role?: 'admin' | 'staff';
    };
    if (!name || !email || !password || !role || !['admin', 'staff'].includes(role)) {
      res.status(400).json({ message: 'Data user tidak lengkap atau role tidak valid.' });
      return;
    }
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, is_active`,
      [name.trim(), email.trim().toLowerCase(), hashPassword(password), role]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// Error handler terpusat untuk DomainError
apiRouter.use((err: unknown, _req: any, res: any, _next: any) => {
  if (err instanceof DomainError) {
    res.status(err.statusCode).json({ message: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ message: 'Terjadi kesalahan internal pada server.' });
});
