import { Request, Response, NextFunction } from 'express';
import { TokenPayload, verifyToken } from '../utils/security';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Token autentikasi tidak ditemukan.' });
    return;
  }

  const token = authHeader.slice(7);
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ message: 'Token tidak valid atau sudah kedaluwarsa.' });
    return;
  }

  req.user = payload;
  next();
}

export function requireRole(allowedRoles: Array<'admin' | 'staff'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Unauthenticated.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ message: 'Akses ditolak: role tidak memiliki izin.' });
      return;
    }
    next();
  };
}
