import type { RedisClientType } from 'redis';

const ONLINE_PREFIX = 'online:'; // online:userId -> socketId

export function onlineKey(userId: string) {
  return `${ONLINE_PREFIX}${userId}`;
}

export async function setOnline(redis: RedisClientType, userId: string, socketId: string) {
  const key = onlineKey(userId);
  // set socketId with TTL to auto-expire if process dies (optional)
  await redis.set(key, socketId);
}

export async function setOffline(redis: RedisClientType, userId: string) {
  const key = onlineKey(userId);
  await redis.del(key);
}

export async function getOnlineSocketId(redis: RedisClientType, userId: string) {
  const key = onlineKey(userId);
  return await redis.get(key);
}
