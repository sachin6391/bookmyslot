import { env } from '../config/env';
import { getRedis } from '../config/redis';
import { randomToken } from '../utils/crypto';

const lockKey = (staffId: string, startAt: Date) => `lock:slot:${staffId}:${startAt.toISOString()}`;

// Delete only if we still own the lock; otherwise we could release someone else's hold.
const RELEASE_SCRIPT = `
if redis.call('get', KEYS[1]) == ARGV[1] then
  return redis.call('del', KEYS[1])
end
return 0`;

/** SET NX PX: succeeds for exactly one caller until the TTL expires. Returns the owner token or null. */
export async function acquireSlotLock(
  staffId: string,
  startAt: Date,
  ttlMs: number = env.SLOT_LOCK_TTL_MS,
): Promise<string | null> {
  const token = randomToken(16);
  const result = await getRedis().set(lockKey(staffId, startAt), token, 'PX', ttlMs, 'NX');
  return result === 'OK' ? token : null;
}

export async function releaseSlotLock(staffId: string, startAt: Date, token: string): Promise<boolean> {
  const deleted = await getRedis().eval(RELEASE_SCRIPT, 1, lockKey(staffId, startAt), token);
  return deleted === 1;
}

export async function isSlotLocked(staffId: string, startAt: Date): Promise<boolean> {
  return (await getRedis().exists(lockKey(staffId, startAt))) === 1;
}
