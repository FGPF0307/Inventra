import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL belum diatur di environment.');
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export async function checkDbHealth(): Promise<boolean> {
  const result = await pool.query('SELECT 1 AS ok');
  return result.rowCount === 1;
}
