export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.originalUrl}`,
    },
  });
}

export function errorHandler(err, _req, res, _next) {
  const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
  const code = err.code || (statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST');

  // Avoid leaking internal stack traces or secrets to API clients
  if (statusCode >= 500) {
    console.error(`[${code}]`, err.message);
  }

  if (Number.isInteger(err.retryAfterSeconds) && err.retryAfterSeconds > 0) {
    res.set('Retry-After', String(err.retryAfterSeconds));
  }

  res.status(statusCode).json({
    error: {
      code,
      message:
        statusCode >= 500 && code === 'INTERNAL_SERVER_ERROR'
          ? 'An unexpected server error occurred.'
          : err.message,
      ...(Number.isInteger(err.retryAfterSeconds)
        ? { retryAfterSeconds: err.retryAfterSeconds }
        : {}),
    },
  });
}
