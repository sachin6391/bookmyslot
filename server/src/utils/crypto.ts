import crypto from 'node:crypto';

export const randomToken = (bytes = 48): string => crypto.randomBytes(bytes).toString('hex');

export const sha256 = (value: string): string =>
  crypto.createHash('sha256').update(value).digest('hex');

export function hmacSha256(secret: string, payload: string | Buffer): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

/** Constant-time comparison so signature checks do not leak timing information. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}
