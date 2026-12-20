import type { CookieOptions, Request, Response } from 'express';
import { env, isProd } from '../config/env';
import * as authService from '../services/auth.service';
import { parse } from '../utils/validate';
import { loginSchema, registerSchema } from '../validators/auth.validator';

export const REFRESH_COOKIE = 'refreshToken';

// The client calls the API through a same-origin proxy (Next.js rewrites), so `lax` works in prod too.
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: 'lax',
  path: '/api/auth',
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
};

function sendAuth(res: Response, result: authService.AuthResult, status = 200) {
  res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions);
  res.status(status).json({ user: result.user, accessToken: result.accessToken });
}

export async function register(req: Request, res: Response) {
  const input = parse(registerSchema, req.body);
  sendAuth(res, await authService.register(input), 201);
}

export async function login(req: Request, res: Response) {
  const input = parse(loginSchema, req.body);
  sendAuth(res, await authService.login(input));
}

export async function refresh(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  sendAuth(res, await authService.refresh(token));
}

export async function logout(req: Request, res: Response) {
  await authService.logout(req.cookies?.[REFRESH_COOKIE] as string | undefined);
  res.clearCookie(REFRESH_COOKIE, { ...cookieOptions, maxAge: undefined });
  res.status(204).end();
}

export async function me(req: Request, res: Response) {
  res.json({ user: await authService.getMe(req.user!.id) });
}
