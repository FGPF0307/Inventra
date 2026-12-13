import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../utils/security';

describe('Security Utils', () => { // Mengelompokkan test yang satu topik
    it('memverifikasi password yang benar dan menolak yang salah', () => {
        const hash = hashPassword('rahasia123'); // Mengubah teks jadi hash scrypt
        expect(verifyPassword('rahasia123', hash)).toBe(true);  // Harus cocok
        expect(verifyPassword('salah', hash)).toBe(false);      // Harus ditolak
    });

    it('membuat token valid dan menolak token yang diubah', () => {
        const token = signToken({ userId: 1, email: 'a@inventra.local', role: 'admin' });
        const payload = verifyToken(token);
        expect(payload?.role).toBe('admin'); // Token asli terbaca rolenya

        expect(verifyToken(token + 'x')).toBeNull(); // Token yang dimodifikasi harus null
    });
});