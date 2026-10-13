import type { NextFunction, Request, Response } from 'express';

/**
 * Central API error boundary.
 *
 * Internal details remain available to server logs and local development, but
 * production responses never echo database, provider, or filesystem errors.
 */
export function apiErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const error = err instanceof Error ? err : new Error(String(err));
  const requestId = (req as Request & { requestId?: string }).requestId;

  console.error('[API-ERROR]', JSON.stringify({
    requestId,
    path: req.path,
    method: req.method,
    error: error.message,
    timestamp: new Date().toISOString(),
  }));

  const response: { error: string; requestId?: string; details?: string } = {
    error: 'Internal Server Error',
    ...(requestId ? { requestId } : {}),
  };

  if (process.env.NODE_ENV !== 'production') {
    response.details = error.message;
  }

  res.status(500).json(response);
}
