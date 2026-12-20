import Redis from 'ioredis';
import { env, isTest } from './env';

/** REDIS_URL=mock (or tests) uses an in-memory Redis so the API runs without a Redis server. */
export const useMockRedis = isTest || env.REDIS_URL === 'mock';

let client: Redis | undefined;

export function createRedisConnection(): Redis {
  if (useMockRedis) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- dev/test-only dependency
    const RedisMock = require('ioredis-mock') as new () => Redis;
    return new RedisMock();
  }
  // BullMQ requires maxRetriesPerRequest: null on its connections.
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
}

/** Shared connection for app commands (slot locks). */
export function getRedis(): Redis {
  client ??= createRedisConnection();
  return client;
}

export async function closeRedis(): Promise<void> {
  if (client) await client.quit();
  client = undefined;
}
