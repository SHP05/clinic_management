import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';
import { env } from './env.js';

const { combine, timestamp, errors, json, colorize, printf } = winston.format;

const prettyFormat = printf(({ level, message, timestamp: ts, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `${ts} [${level}]: ${message}${metaStr}`;
});

const fileTransport = new DailyRotateFile({
  filename: path.join(process.cwd(), 'logs', 'app-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '14d',
  format: combine(timestamp(), errors({ stack: true }), json()),
});

const errorFileTransport = new DailyRotateFile({
  filename: path.join(process.cwd(), 'logs', 'error-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '30d',
  level: 'error',
  format: combine(timestamp(), errors({ stack: true }), json()),
});

const consoleTransport = new winston.transports.Console({
  format: combine(
    colorize({ all: true }),
    timestamp({ format: 'HH:mm:ss' }),
    errors({ stack: true }),
    prettyFormat
  ),
});

export const logger = winston.createLogger({
  level: env.LOG_LEVEL,
  exitOnError: false,
  transports: [
    consoleTransport,
    ...(env.NODE_ENV === 'production' ? [fileTransport, errorFileTransport] : []),
  ],
});

// Morgan stream for HTTP request logging
export const httpLogStream = {
  write: (message: string) => {
    logger.http(message.trim());
  },
};
