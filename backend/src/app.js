import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import healthRoutes from './routes/healthRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import voiceNoteRoutes from './routes/voiceNoteRoutes.js';
import followUpRoutes from './routes/followUpRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';

const app = express();

// Security headers
app.use(helmet());

// Restrict CORS to local frontend origin (supports localhost & 127.0.0.1 variants)
const allowedOrigins = new Set([
  env.FRONTEND_ORIGIN,
  env.FRONTEND_ORIGIN.replace('localhost', '127.0.0.1'),
  env.FRONTEND_ORIGIN.replace('127.0.0.1', 'localhost'),
]);

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser tools (curl/health checks) or explicit allowed local origin
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      const err = new Error('Origin not allowed by CORS policy.');
      err.statusCode = 403;
      err.code = 'CORS_FORBIDDEN';
      return callback(err);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.use(express.json({ limit: '1mb' }));

// API Routes
app.use('/api/health', healthRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/voice-notes', voiceNoteRoutes);
app.use('/api/follow-ups', followUpRoutes);

// Catch-all & centralized error handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
