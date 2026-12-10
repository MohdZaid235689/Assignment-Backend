import { paginationSchema, objectId, text } from '../../security/schemas.js';
import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import Organization from '../../models/Organization.js';
import Event from '../../models/Event.js';
import Registration from '../../models/Registration.js';
import { z } from 'zod';

const router = Router();
router.use(requireAuth, requireRole('admin'));
router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const [organizations, events, registrations] = await Promise.all([
      Organization.countDocuments(),
      Event.countDocuments(),
      Registration.countDocuments({ status: 'confirmed' }),
    ]);
    res.json({ success: true, data: { organizations, events, registrations } });
  }),
);
router.get(
  '/organizations',
  asyncHandler(async (req, res) => {
    const { page, limit } = paginationSchema.parse(req.query);
    const [data, total] = await Promise.all([
      Organization.find()
        .select('-passwordHash')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Organization.countDocuments(),
    ]);
    res.json({
      success: true,
      data,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }),
);
router.patch(
  '/organizations/:id/active',
  asyncHandler(async (req, res) => {
    objectId.parse(req.params.id);
    const { isActive } = z.object({ isActive: z.boolean() }).strict().parse(req.body);
    const org = await Organization.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive }, $inc: { sessionVersion: 1 } },
      { new: true },
    ).select('-passwordHash');
    res.json({ success: true, data: org });
  }),
);
router.get(
  '/events',
  asyncHandler(async (req, res) => {
    return res.json({
      success: true,
      data: await Event.find().sort({ createdAt: -1 }).limit(100).lean(),
    });
  }),
);
router.patch(
  '/events/:id/takedown',
  asyncHandler(async (req, res) => {
    objectId.parse(req.params.id);
    const { reason } = z
      .object({ reason: text(500).min(3) })
      .strict()
      .parse(req.body);
    const event = await Event.findByIdAndUpdate(
      req.params.id,
      { $set: { status: 'unpublished', takedownReason: reason }, $inc: { __v: 1 } },
      { new: true },
    );
    res.json({ success: true, data: event });
  }),
);
export default router;
