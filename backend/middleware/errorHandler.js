const config = require('../config/env');

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`
  });
}

function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || (err.name === 'ValidationError' ? 400 : err.code === 11000 ? 409 : 500);
  let message = err.message || 'Internal server error';

  if (err.code === 11000) {
    const duplicateFields = Object.keys(err.keyPattern || {}).join(', ');
    message = `Duplicate value for unique field(s): ${duplicateFields || 'record'}`;
  } else if (err.name === 'CastError') {
    message = `Invalid identifier format for ${err.path}`;
  }

  const payload = {
    success: false,
    message
  };

  if (err.details) {
    payload.errors = err.details;
  }

  if (config.nodeEnv === 'development' && statusCode >= 500) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}

module.exports = {
  notFoundHandler,
  errorHandler
};
