import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { User, type IUser } from '../models/User';
import { RefreshToken } from '../models/RefreshToken';
import { ApiError } from '../utils/ApiError';
import { randomToken, sha256 } from '../utils/crypto';
import { signAccessToken } from '../utils/jwt';
import type { LoginInput, RegisterInput } from '../validators/auth.validator';

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: IUser['role'];
  businessId?: string;
}

export function toPublicUser(user: IUser): PublicUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    businessId: user.businessId?.toString(),
  };
}

export function createAccessToken(user: IUser): string {
  return signAccessToken({
    sub: user._id.toString(),
    role: user.role,
    businessId: user.businessId?.toString(),
  });
}

async function createRefreshToken(userId: IUser['_id'], family = randomToken(16)): Promise<string> {
  const token = randomToken();
  const ttlMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
  await RefreshToken.create({
    userId,
    tokenHash: sha256(token),
    family,
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return token;
}

async function issueTokens(user: IUser, family?: string): Promise<AuthResult> {
  return {
    user: toPublicUser(user),
    accessToken: createAccessToken(user),
    refreshToken: await createRefreshToken(user._id, family),
  };
}

export async function register(input: RegisterInput): Promise<AuthResult> {
  const exists = await User.exists({ email: input.email });
  if (exists) throw ApiError.conflict('Email is already registered');

  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await User.create({ ...input, passwordHash });
  return issueTokens(user);
}

export async function login(input: LoginInput): Promise<AuthResult> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  const valid = user && (await bcrypt.compare(input.password, user.passwordHash));
  if (!user || !valid) throw ApiError.unauthorized('Invalid email or password');
  return issueTokens(user);
}

/**
 * Refresh-token rotation: every refresh token can be used once.
 * If an already-used (revoked) token is presented again, someone stole it,
 * so the whole token family (that login session) is revoked.
 */
export async function refresh(token: string | undefined): Promise<AuthResult> {
  if (!token) throw ApiError.unauthorized('Missing refresh token');

  const stored = await RefreshToken.findOne({ tokenHash: sha256(token) });
  if (!stored || stored.expiresAt < new Date()) throw ApiError.unauthorized('Invalid refresh token');

  if (stored.revokedAt) {
    await RefreshToken.updateMany({ family: stored.family }, { revokedAt: new Date() });
    throw ApiError.unauthorized('Refresh token reuse detected');
  }

  // Atomic "use once": only one concurrent refresh can flip revokedAt.
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: stored._id, revokedAt: { $exists: false } },
    { revokedAt: new Date() },
  );
  if (!claimed) throw ApiError.unauthorized('Refresh token already used');

  const user = await User.findById(stored.userId);
  if (!user) throw ApiError.unauthorized('User no longer exists');
  return issueTokens(user, stored.family);
}

export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  const stored = await RefreshToken.findOne({ tokenHash: sha256(token) });
  if (stored) await RefreshToken.updateMany({ family: stored.family }, { revokedAt: new Date() });
}

export async function getMe(userId: string): Promise<PublicUser> {
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');
  return toPublicUser(user);
}
