import { Router } from 'express';
import bcrypt from 'bcryptjs';
import Organization from '../../models/Organization.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { requireAuth, sessionUser } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { registerSchema, loginSchema, profileSchema } from '../../security/schemas.js';
import { upload } from '../../security/uploads.js';
import { cookieOptions, signSession } from '../../security/tokens.js';
import { processAndUpload } from '../uploads/image.service.js';

const router = Router();
const dummyHash = bcrypt.hashSync('Timing-only-value-not-a-real-account', 12);

function respondSession(res, user, status = 200) {
  return res
    .cookie('gatherly_token', signSession(user), { ...cookieOptions, maxAge: 7 * 864e5 })
    .status(status)
    .json({ success: true, data: { user: user.toJSON() } });
}

router.post(
  '/register',
  upload.single('logo'),
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    if (await Organization.exists({ email: req.body.email })) {
      throw new ApiError(
        409,
        'EMAIL_TAKEN',
        'An account with this email already exists.',
      );
    }
    const { password, ...rest } = req.body;
    // Reserve the real organization ID before naming uploaded assets.
    const user = new Organization({
      ...rest,
      passwordHash: await bcrypt.hash(password, 12),
    });
    if (req.file) {
      user.logo = await processAndUpload(req.file, { kind: 'orgLogo', orgId: user.id });
    }
    await user.save();
    respondSession(res, user, 201);
  }),
);
router.post(
  '/login',
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const user = await Organization.findOne({ email: req.body.email }).select(
      '+passwordHash',
    );
    const valid = await bcrypt.compare(
      req.body.password,
      user?.passwordHash || dummyHash,
    );
    if (!user || !valid || !user.isActive) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    respondSession(res, user);
  }),
);
router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    if (req.cookies?.gatherly_token) {
      try {
        const user = await sessionUser(req.cookies.gatherly_token);
        await Organization.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });
      } catch {
        /* Expired sessions can still clear the browser cookie. */
      }
    }
    res
      .clearCookie('gatherly_token', cookieOptions)
      .json({ success: true, data: { message: 'Logged out' } });
  }),
);
router.get('/me', requireAuth, (req, res) => {
  return res.json({ success: true, data: { user: req.user.toJSON() } });
});
router.patch(
  '/profile',
  requireAuth,
  validate(profileSchema),
  asyncHandler(async (req, res) => {
    Object.assign(req.user, req.body);
    await req.user.save();
    res.json({ success: true, data: { user: req.user.toJSON() } });
  }),
);
export default router;
