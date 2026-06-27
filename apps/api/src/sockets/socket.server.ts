import { Server as HttpServer } from 'http';
import { Server as SocketServer, Socket } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { verifyAccessToken } from '../shared/utils/jwt.js';
import { prisma } from '@vaidyadesk/database';

let io: SocketServer | null = null;

export function initializeSocket(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGINS.split(','),
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    pingTimeout: 30000,
    pingInterval: 25000,
  });

  // ── Auth middleware ─────────────────────────────────────────
  io.use(async (socket: Socket, next) => {
    try {
      const token =
        socket.handshake.auth['token'] as string ??
        socket.handshake.headers['authorization']?.replace('Bearer ', '');

      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const payload = verifyAccessToken(token);
      (socket as Record<string, unknown>)['userId'] = payload.sub;
      (socket as Record<string, unknown>)['tenantId'] = payload.tid;
      (socket as Record<string, unknown>)['userRole'] = payload.role;

      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  // ── Connection handler ─────────────────────────────────────
  io.on('connection', (socket: Socket) => {
    const userId = (socket as Record<string, unknown>)['userId'] as string;
    const tenantId = (socket as Record<string, unknown>)['tenantId'] as string;

    logger.info(`Socket connected: ${socket.id} (user: ${userId})`);

    // Join tenant room — all clinic users share real-time updates
    if (tenantId) {
      socket.join(`tenant:${tenantId}`);
      socket.join(`user:${userId}`);
    }

    // ── Queue subscription ────────────────────────────────────
    socket.on('subscribe:queue', async (data: { doctorId: string; date?: string }) => {
      const roomId = `queue:${tenantId}:${data.doctorId}`;
      socket.join(roomId);
      logger.debug(`Socket ${socket.id} subscribed to queue room: ${roomId}`);

      // Send current queue on subscribe
      try {
        const today = new Date();
        const dayStart = new Date(today.setHours(0, 0, 0, 0));
        const dayEnd = new Date(today.setHours(23, 59, 59, 999));

        const queue = await prisma.appointment.findMany({
          where: {
            tenantId,
            doctorId: data.doctorId,
            appointmentDate: { gte: dayStart, lte: dayEnd },
            status: { in: ['WAITING', 'IN_PROGRESS', 'SCHEDULED'] },
            deletedAt: null,
          },
          orderBy: { tokenNumber: 'asc' },
          include: {
            patient: { select: { firstName: true, lastName: true, uhid: true } },
          },
        });

        socket.emit('queue:current', { queue, tenantId, doctorId: data.doctorId });
      } catch (err) {
        logger.error('Error fetching queue for socket:', err);
      }
    });

    socket.on('unsubscribe:queue', (data: { doctorId: string }) => {
      socket.leave(`queue:${tenantId}:${data.doctorId}`);
    });

    // ── Typing indicator for prescription form ────────────────
    socket.on('prescription:typing', (data: { prescriptionId: string }) => {
      socket.to(`tenant:${tenantId}`).emit('prescription:user-typing', {
        userId,
        prescriptionId: data.prescriptionId,
      });
    });

    socket.on('disconnect', (reason) => {
      logger.info(`Socket disconnected: ${socket.id} (${reason})`);
    });

    socket.on('error', (err) => {
      logger.error(`Socket error ${socket.id}:`, err);
    });
  });

  logger.info('✅ Socket.io initialized');
  return io;
}

export function getSocketServer(): SocketServer {
  if (!io) throw new Error('Socket server not initialized');
  return io;
}

// ── Emit helpers ─────────────────────────────────────────────
export const socketEvents = {
  // Queue updates
  queueUpdated(tenantId: string, doctorId: string, queueData: unknown) {
    getSocketServer()
      .to(`queue:${tenantId}:${doctorId}`)
      .emit('queue:updated', queueData);
  },

  appointmentStatusChanged(tenantId: string, appointmentData: unknown) {
    getSocketServer()
      .to(`tenant:${tenantId}`)
      .emit('appointment:status-changed', appointmentData);
  },

  newAppointment(tenantId: string, appointmentData: unknown) {
    getSocketServer()
      .to(`tenant:${tenantId}`)
      .emit('appointment:new', appointmentData);
  },

  prescriptionFinalized(tenantId: string, prescriptionData: unknown) {
    getSocketServer()
      .to(`tenant:${tenantId}`)
      .emit('prescription:finalized', prescriptionData);
  },

  notifyUser(userId: string, event: string, data: unknown) {
    getSocketServer()
      .to(`user:${userId}`)
      .emit(event, data);
  },
};
