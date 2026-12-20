import type http from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { verifyAccessToken } from '../utils/jwt';

let io: Server | undefined;

export const businessRoom = (businessId: string) => `business:${businessId}`;

/** Owners/staff authenticate with their access token and join their business room only. */
export function initSocket(server: http.Server): Server {
  io = new Server(server, { cors: { origin: env.CLIENT_URL.split(','), credentials: true } });

  io.use((socket, next) => {
    try {
      const payload = verifyAccessToken(String(socket.handshake.auth.token ?? ''));
      if (!payload.businessId || payload.role === 'customer') return next(new Error('Forbidden'));
      socket.data.businessId = payload.businessId;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    void socket.join(businessRoom(socket.data.businessId as string));
  });
  return io;
}

export function emitToBusiness(businessId: string, event: string, payload: unknown): void {
  io?.to(businessRoom(businessId)).emit(event, payload);
}

export async function closeSocket(): Promise<void> {
  await io?.close();
  io = undefined;
}
