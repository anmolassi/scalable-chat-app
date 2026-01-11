import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';

import { Server, Socket } from 'socket.io';
import { redis } from '../main';

@WebSocketGateway({ cors: { origin: '*' } })
export class EventsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;

  TTL_SECONDS = 60;

  /** ---------------- CONNECTION ---------------- **/
  async handleConnection(client: Socket) {
    const username = client.handshake.auth?.username;
    if (!username) {
      client.disconnect();
      return;
    }

    const socketId = client.id;

    // Atomic write
    await redis
      .multi()
      .hSet("userToSocket", username, socketId)
      .set(`socketToUser:${socketId}`, username, { EX: this.TTL_SECONDS })
      .exec();

    console.log(`🔵 Connected: ${username} (${socketId})`);

    client.broadcast.emit("user-joined", { username });
    this.server.emit("online-users", await this.getOnlineUsers());
  }

  /** ---------------- DISCONNECT ---------------- **/
  async handleDisconnect(client: Socket) {
    const socketId = client.id;

    const username = await redis.get(`socketToUser:${socketId}`);

    if (username) {
      await redis
        .multi()
        .del(`socketToUser:${socketId}`)
        .hDel("userToSocket", username)
        .exec();
    }

    console.log(`🔴 Disconnected: ${username || "unknown"}`);

    this.server.emit("user-left", { username });
    this.server.emit("online-users", await this.getOnlineUsers());
  }

  /** ---------------- HEARTBEAT ---------------- **/
  @SubscribeMessage("heartbeat")
  async handleHeartbeat(@ConnectedSocket() client: Socket) {
    const socketId = client.id;
    const username = await redis.get(`socketToUser:${socketId}`);

    if (!username) return;

    await redis.expire(`socketToUser:${socketId}`, this.TTL_SECONDS);
    // this.server.emit("online-users", await this.getOnlineUsers());
  }

  /** ---------------- PUBLIC MESSAGE ---------------- **/
  @SubscribeMessage("newMessage")
  async handleNewMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() message: string
  ) {
    this.server.emit("message", {
      message,
      from: client.id,
    });
  }

  /** ---------------- PRIVATE MESSAGE ---------------- **/
  @SubscribeMessage("privateMessage")
  async handlePrivateMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { to: string; message: string }
  ) {
    const { to, message } = data;

    const receiverSocketId = await redis.hGet("userToSocket", to);
    if (!receiverSocketId) return;

    /** Validate that receiver socket is active */
    const exists = await redis.exists(`socketToUser:${receiverSocketId}`);
    if (!exists) {
      // stale mapping cleanup
      await redis.hDel("userToSocket", to);
      return;
    }

    const fromUsername = await redis.get(`socketToUser:${client.id}`);
    if (!fromUsername) return;

    this.server.to(receiverSocketId).emit("private-message", {
      fromUsername,
      message,
    });

    console.log(`📩 ${fromUsername} → ${to}: ${message}`);
  }

  /** ---------------- UTILS: Get all online users ---------------- **/
  private async getOnlineUsers() {
    const map = await redis.hGetAll("userToSocket");
    const users: any[] = [];

    for (const username of Object.keys(map)) {
      const socketId = map[username];

      // check if socket exists (not expired)
      const alive = await redis.exists(`socketToUser:${socketId}`);

      if (!alive) {
        // clean stale user
        await redis.hDel("userToSocket", username);
        continue;
      }

      users.push({ username, id: socketId });
    }

    return users;
  }
}
