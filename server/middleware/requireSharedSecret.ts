/**
 * requireSharedSecret(envName, headerName)
 *
 * Middleware that enforces a shared-secret gate for internal/gateway routes.
 *
 * Behaviour:
 *  - If the env variable (envName) is unset or empty → 503 { error: 'NOT_CONFIGURED' }
 *  - If the request header (headerName) is missing or length differs → 401 { error: 'UNAUTHORIZED' }
 *  - If the header value differs from the secret (compared with timingSafeEqual) → 401 { error: 'UNAUTHORIZED' }
 *  - If the header matches the secret → calls next()
 */

import { RequestHandler, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

export function requireSharedSecret(envName: string, headerName: string): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const secret = process.env[envName];

    // Variable unset or empty → fail closed with 503
    if (!secret) {
      res.status(503).json({ error: 'NOT_CONFIGURED' });
      return;
    }

    const header = req.headers[headerName.toLowerCase()];
    const provided = Array.isArray(header) ? header[0] : header;

    // Header missing → 401
    if (!provided) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    // Length mismatch → 401 (no timing leak, still reject immediately)
    if (provided.length !== secret.length) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    // Constant-time comparison
    const secretBuf = Buffer.from(secret, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');

    if (!crypto.timingSafeEqual(secretBuf, providedBuf)) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    next();
  };
}
