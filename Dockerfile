# --- STAGE 1: BUILDER (khusus compile TypeScript) ---
FROM node:22-alpine AS builder

WORKDIR /app

# Install semua dependencies (termasuk devDependencies: typescript, dll.)
COPY package*.json ./
RUN npm ci

# Salin konfigurasi TS & source code lalu compile ke folder dist/
COPY tsconfig.json ./
COPY src ./src
RUN npm run build


# --- STAGE 2: RUNNER (image produksi yang bersih & ramping) ---
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

# Install HANYA dependencies produksi (cors, dotenv, express, pg)
# vitest, supertest, tsx, typescript TIDAK ikut terinstall di sini
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Ambil hanya hasil compile dist/ dari Stage 1
COPY --from=builder /app/dist ./dist
COPY frontend ./frontend

# Jalankan sebagai user non-root (bawaan image node:alpine)
USER node

EXPOSE 3000

CMD ["node", "dist/server.js"]