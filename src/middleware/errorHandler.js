import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';

export function notFound(_req, _res, next) {
  next(new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.'));
}
export function errorHandler(error, req, res, _next) {
  let status =
    Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
      ? error.status
      : 500;
  let code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
  let message =
    error instanceof ApiError
      ? error.message
      : 'An unexpected error occurred. Please try again.';
  let details = error instanceof ApiError ? error.details : undefined;
  if (error instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = error.issues[0]?.message || 'Please check the submitted information.';
    details = error.flatten().fieldErrors;
  }
  if (error.name === 'MulterError') {
    status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    code = 'UPLOAD_ERROR';
    message =
      error.code === 'LIMIT_FILE_SIZE'
        ? 'Images must be 5 MB or smaller.'
        : 'The upload exceeds the allowed file or field limits.';
  }
  if (error.name === 'ValidationError') {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Please check the submitted information.';
    details = Object.fromEntries(
      Object.keys(error.errors || {}).map((key) => {
        return [key, 'Enter a valid value.'];
      }),
    );
  }
  if (error.name === 'CastError') {
    status = 400;
    code = 'INVALID_ID';
    message = 'The supplied resource ID is invalid.';
  }
  if (error.name === 'VersionError') {
    status = 409;
    code = 'CONCURRENT_UPDATE';
    message = 'This event changed while you were editing it. Refresh and try again.';
  }
  if (error.code === 11000) {
    status = 409;
    code = 'CONFLICT';
    message = 'This record already exists.';
  }
  if (error.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'The request contains invalid JSON.';
  }
  if (error.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'The submitted data is too large.';
  }
  if (status >= 500) {
    const knownDatabaseOutage =
      error instanceof ApiError &&
      status === 503 &&
      error.code === 'DATABASE_UNAVAILABLE';

    if (!knownDatabaseOutage) {
      code = 'INTERNAL_ERROR';
      message = 'An unexpected error occurred. Please try again.';
    }

    details = undefined;
    console.error(
      JSON.stringify({
        event: 'server_error',
        requestId: req.requestId,
        type: error.name || 'Error',
      }),
    );
  }
  res.status(status).json({
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
      ...(req.requestId ? { requestId: req.requestId } : {}),
    },
  });
}
