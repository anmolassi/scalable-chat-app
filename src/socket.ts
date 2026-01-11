import { Server } from 'socket.io';
import type { RedisClientType } from 'redis';
import { createAdapter } from '@socket.io/redis-adapter';
import { v4 as uuidv4 } from 'uuid';
import {
  enqueuePending,
  drainPending,
  removePendingItem,
} from './messageQueue';
import {
  setOnline,
  setOffline,
  getOnlineSocketId,
} from './connectionService';

export function attachSocket(
  server: any,
  redisPub: RedisClientType,
  redisSub: RedisClientType,
) {
  const io = new Server(server, { cors: { origin: '*' } });
  io.adapter(createAdapter(redisPub, redisSub));

  io.on('connection', (socket) => {
    console.log('socket connected', socket.id);

    // Expect client to send "register" with { userId }
    let registeredUser: string | null = null;

    socket.on('register', async ({ userId }) => {
      if (!userId) return;
      registeredUser = userId;
      // mark online
      await setOnline(redisPub, userId, socket.id);

      // drain pending
      const pendings = await drainPending(redisPub, userId);
      for (const m of pendings) {
        socket.emit('chat-message', m);
      }
    });

    socket.on('chat-message', async (payload) => {
      // payload: { to, body }
      const { to, body } = payload;
      if (!to) return;

      const message = {
        messageId: uuidv4(),
        from: registeredUser || null,
        to,
        body,
        ts: Date.now(),
      };

      // find whether destination user is online anywhere
      const destSocketId = await getOnlineSocketId(redisPub, to);
      if (destSocketId) {
        // broadcast a directed message to socketId using adapter
        // the adapter gives rooms named after socket ids automatically
        io.to(destSocketId).emit('chat-message', message);
        // If you want stronger guarantees, wait for ack before not enqueueing
        // We'll rely on client ack to remove pending if needed
        // To be safe, also enqueue and rely on client to dedupe upon reconnect
        await enqueuePending(redisPub, to, message);
      } else {
        // store pending
        await enqueuePending(redisPub, to, message);
      }
    });

    socket.on('ack', async ({ messageId, userId }) => {
      // client acknowledges messageId delivered
      if (!messageId || !userId) return;
      await removePendingItem(redisPub, userId, messageId);
    });

    socket.on('disconnect', async (reason) => {
      console.log('socket disconnect', socket.id, reason);
      if (registeredUser) {
        await setOffline(redisPub, registeredUser);
      }
    });
  });

  return io;
}
