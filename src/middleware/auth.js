import Organization from '../models/Organization.js';
import { ApiError } from '../utils/ApiError.js';
import { verifySession } from '../security/tokens.js';

export async function sessionUser(token) {
  const payload = verifySession(token);
  const user = await Organization.findById(payload.sub);
  if (!user || !user.isActive || (user.sessionVersion || 0) !== (payload.v || 0)) {
    throw new Error('Inactive session');
  }

  return user;
}
export async function requireAuth(req, res, next) {
  try {
    if (!req.cookies?.gatherly_token) {
      throw new Error('Missing session');
    }
    req.user = await sessionUser(req.cookies.gatherly_token);
    res.set('Cache-Control', 'no-store');
    next();
  } catch {
    next(new ApiError(401, 'UNAUTHORIZED', 'Please log in to continue.'));
  }
}
export const requireRole = (role) => {
  return (req, _res, next) => {
    return req.user?.role === role
      ? next()
      : next(
          new ApiError(
            403,
            'FORBIDDEN',
            'You do not have permission to perform this action.',
          ),
        );
  };
};
