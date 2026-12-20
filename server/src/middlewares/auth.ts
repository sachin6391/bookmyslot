import type { NextFunction, Request, Response } from 'express';
import type { Role } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { verifyAccessToken } from '../utils/jwt';

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw ApiError.unauthorized('Missing access token');
  try {
    const payload = verifyAccessToken(header.slice(7));
    req.user = { id: payload.sub, role: payload.role, businessId: payload.businessId };
    next();
  } catch {
    throw ApiError.unauthorized('Invalid or expired access token');
  }
}

/** Sets req.user when a valid token is present, but never blocks the request. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const payload = verifyAccessToken(header.slice(7));
      req.user = { id: payload.sub, role: payload.role, businessId: payload.businessId };
    } catch {
      // ignore: public routes work without a user
    }
  }
  next();
}

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) throw ApiError.forbidden('Insufficient role');
    next();
  };

/** Tenant guard: owner/staff routes need a businessId in the token. */
export function requireBusiness(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.businessId) throw ApiError.forbidden('Create your business first');
  next();
}

/** The businessId of the logged-in owner/staff. Use after requireBusiness. */
export const tenantId = (req: Request): string => req.user!.businessId!;
