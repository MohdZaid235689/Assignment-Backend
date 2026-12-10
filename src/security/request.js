import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function requestContext(req, res, next) {
  req.requestId = randomUUID();
  res.set('X-Request-ID', req.requestId);
  res.set('Cache-Control', 'no-store');
  next();
}
export function csrfGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const origin = req.get('origin');
  if (
    req.get('X-EventDesk-Request') !== '1' ||
    (origin && origin !== new URL(env.CLIENT_URL).origin)
  ) {
    return next(
      new ApiError(
        403,
        'REQUEST_ORIGIN',
        'This request could not be verified. Refresh the page and try again.',
      ),
    );
  }
  next();
}

function inspect(value, depth = 0) {
  if (depth > 20) {
    throw new ApiError(400, 'INVALID_INPUT', 'The submitted data is nested too deeply.');
  }
  if (!value || typeof value !== 'object') {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (
      key.startsWith('$') ||
      key.includes('.') ||
      ['__proto__', 'prototype', 'constructor'].includes(key)
    ) {
      throw new ApiError(400, 'INVALID_INPUT', 'The request contains an invalid field.');
    }
    inspect(child, depth + 1);
  }
}

export function inputEnvelope(req, _res, next) {
  try {
    inspect(req.query);
    inspect(req.body);
    next();
  } catch (error) {
    next(error);
  }
}
export function securityLogger(req, res, next) {
  res.on('finish', () => {
    if ([401, 403, 429].includes(res.statusCode)) {
      console.warn(
        JSON.stringify({
          event: 'security_response',
          requestId: req.requestId,
          method: req.method,
          route: req.route?.path || 'unmatched',
          status: res.statusCode,
        }),
      );
    }
  });
  next();
}
