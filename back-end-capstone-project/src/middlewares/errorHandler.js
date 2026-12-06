class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_SERVER_ERROR', details = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

const notFoundHandler = (req, res, next) => {
  next(
    new AppError(
      `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan`,
      404,
      'ROUTE_NOT_FOUND'
    )
  );
};

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = 500;
  let code = 'INTERNAL_SERVER_ERROR';
  let message = 'Terjadi kesalahan pada server.';
  let details = null;

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Format JSON pada request body tidak valid.';
  } else if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err && err.code === '22P02') {
    statusCode = 400;
    code = 'INVALID_INPUT';
    message = 'Format parameter input tidak valid.';
  } else if (err && (err.code === 'ECONNREFUSED' || err.code === '57P01')) {
    statusCode = 503;
    code = 'DATABASE_UNAVAILABLE';
    message = 'Koneksi ke database sedang tidak tersedia.';
  }

  if (statusCode >= 500) {
    console.error(`[${code}] ${err && err.message ? err.message : err}`);
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  });
};

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
