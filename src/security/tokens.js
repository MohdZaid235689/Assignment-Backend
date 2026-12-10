import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};
export const signSession = (user) => {
  return jwt.sign({ sub: user.id, v: user.sessionVersion || 0 }, env.JWT_SECRET, {
    algorithm: 'HS256',
    audience: 'eventdesk-session',
    expiresIn: env.JWT_EXPIRES_IN,
  });
};
export function verifySession(token) {
  const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  if (
    typeof payload !== 'object' ||
    !/^[a-f\d]{24}$/i.test(payload.sub) ||
    (payload.aud && payload.aud !== 'eventdesk-session')
  ) {
    throw new Error('Invalid session');
  }

  return payload;
}
export const receiptCookie = (id) => {
  return `eventdesk_receipt_${id}`;
};
export const signReceipt = (id) => {
  return jwt.sign({ sub: id }, env.JWT_SECRET, {
    algorithm: 'HS256',
    audience: 'eventdesk-confirmation',
    expiresIn: '1d',
  });
};
export function verifyReceipt(token, id) {
  try {
    return (
      jwt.verify(token, env.JWT_SECRET, {
        algorithms: ['HS256'],
        audience: 'eventdesk-confirmation',
      }).sub === id
    );
  } catch {
    return false;
  }
}
