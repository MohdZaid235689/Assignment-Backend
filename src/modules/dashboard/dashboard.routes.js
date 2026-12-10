import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import Event from '../../models/Event.js';
import Registration from '../../models/Registration.js';

const router = Router();
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const now = new Date();
    const [
      totalEvents,
      activeEvents,
      regAgg,
      upcomingEvents,
      pastEvents,
      recentRegistrations,
    ] = await Promise.all([
      Event.countDocuments({ org: req.user.id }),
      Event.countDocuments({ org: req.user.id, status: 'published' }),
      Event.aggregate([
        { $match: { org: req.user._id } },
        { $group: { _id: null, total: { $sum: '$totalRegistered' } } },
      ]),
      Event.find({ org: req.user.id, date: { $gte: now } })
        .sort({ date: 1 })
        .limit(5)
        .lean(),
      Event.find({ org: req.user.id, date: { $lt: now } })
        .sort({ date: -1 })
        .limit(5)
        .lean(),
      Registration.find({ org: req.user.id, status: 'confirmed' })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('event', 'name slug')
        .lean(),
    ]);
    res.json({
      success: true,
      data: {
        totalEvents,
        activeEvents,
        totalRegistrations: regAgg[0]?.total || 0,
        upcomingEvents,
        pastEvents,
        recentRegistrations,
      },
    });
  }),
);
export default router;
