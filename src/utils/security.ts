import crypto from 'crypto';

const AUTH_SECRET = process.env.AUTH_SECRET || 'local_dev_secret';
const PASSWORD_SALT = 'inventra_salt';

export interface TokenPayload {
  userId: number;
  email: string;
  role: 'admin' | 'staff';
  exp: number;
}

export function hashPassword(plain: string): string {
  return crypto.scryptSync(plain, PASSWORD_SALT, 64).toString('hex');
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(plain, PASSWORD_SALT, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 8 * 3600): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(encoded)
    .digest('base64url');

  if (signature !== expectedSig) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}
