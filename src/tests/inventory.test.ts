import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../server';       // Import Express app langsung (tanpa listen port)
import { pool } from '../db/pool'; // Pool PostgreSQL untuk cleanup/tutup koneksi

let adminToken = '';
let staffToken = '';

beforeAll(async () => {
    // Jalan SEKALI sebelum seluruh test dimulai: login untuk mendapatkan JWT/Bearer token
    const adminRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@inventra.local', password: 'admin123' });
    expect(adminRes.status).toBe(200);
    adminToken = adminRes.body.token;

    const staffRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'staff@inventra.local', password: 'staff123' });
    expect(staffRes.status).toBe(200);
    staffToken = staffRes.body.token;
});

afterAll(async () => {
    // Jalan SEKALI setelah seluruh test selesai: tutup koneksi DB agar terminal tidak hang
    await pool.end();
});

describe('RBAC & Concurrency Gudang', () => {
    it('menolak Staff saat mencoba membuat rak baru (403 Forbidden)', async () => {
        const res = await request(app)
            .post('/api/racks')
            .set('Authorization', `Bearer ${staffToken}`) // Pasang header Bearer token staff
            .send({ code: 'RK-TEST', name: 'Rak Test', zone: 'Z1' });

        expect(res.status).toBe(403); // Harus ditolak oleh requireRole(['admin'])
    });

    it('mencegah stok minus saat dua check-out berjalan bersamaan', async () => {
        const sku = `TEST-CONC-${Date.now()}`;
        // 1. Admin check-in barang uji sebanyak 10 unit
        const ci = await request(app)
            .post('/api/items/check-in')
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ sku, name: 'Barang Uji', unit: 'pcs', rackId: 1, quantity: 10 });
        expect(ci.status).toBe(201);
        const itemId = ci.body.itemId;

        // 2. Kirim 2 request check-out BERSAMAAN masing-masing 8 unit (total diminta 16 > stok 10)
        const [r1, r2] = await Promise.all([
            request(app).post('/api/items/check-out').set('Authorization', `Bearer ${staffToken}`).send({ itemId, quantity: 8 }),
            request(app).post('/api/items/check-out').set('Authorization', `Bearer ${staffToken}`).send({ itemId, quantity: 8 }),
        ]);

        // 3. Karena ada SELECT ... FOR UPDATE, tepat 1 sukses (200) dan 1 ditolak (409 Conflict)
        const statuses = [r1.status, r2.status].sort();
        expect(statuses).toEqual([200, 409]);
    });
});