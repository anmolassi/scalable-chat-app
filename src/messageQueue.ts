import type { RedisClientType } from 'redis';

const PENDING_PREFIX = 'pending:'; // list per user

export function pendingKey(userId: string) {
  return `${PENDING_PREFIX}${userId}`;
}

export async function enqueuePending(
  redis: RedisClientType,
  userId: string,
  message: any,
) {
  // message should be JSON serializable and include messageId
  const key = pendingKey(userId);
  await redis.rPush(key, JSON.stringify(message));
}

export async function drainPending(redis: RedisClientType, userId: string) {
  const key = pendingKey(userId);
  const list = await redis.lRange(key, 0, -1);
  if (list.length === 0) return [];
  // Optionally delete after reading (simple approach)
  await redis.del(key);
  return list.map((s) => JSON.parse(s));
}

export async function removePendingItem(
  redis: RedisClientType,
  userId: string,
  messageId: string,
) {
  // simple approach: remove first matching JSON string containing messageId
  const key = pendingKey(userId);
  const list = await redis.lRange(key, 0, -1);
  for (const item of list) {
    try {
      const parsed = JSON.parse(item);
      if (parsed.messageId === messageId) {
        await redis.lRem(key, 1, item);
        return true;
      }
    } catch (e) {
      // ignore
    }
  }
  return false;
}
