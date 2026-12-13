import express from 'express';
import cors from 'cors';
import path from 'path';
import dotenv from 'dotenv';
import { checkDbHealth } from './db/pool';
import { apiRouter } from './routes/api';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(express.json());

// Sajikan 1 halaman frontend HTML/CSS/JS sederhana
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.get('/health', async (_req, res) => {
  try {
    const dbOk = await checkDbHealth();
    res.json({ status: 'ok', database: dbOk ? 'connected' : 'disconnected' });
  } catch {
    res.status(503).json({ status: 'error', database: 'disconnected' });
  }
});

app.use('/api', apiRouter);

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server inventori berjalan di http://localhost:${PORT}`);
  });
}

export default app;
