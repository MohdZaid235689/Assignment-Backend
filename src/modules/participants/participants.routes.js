import { csvCell } from '../../security/csv.js';
import { objectId, participantQuerySchema, escapeRegex } from '../../security/schemas.js';
import { Router } from 'express';

import Event from '../../models/Event.js';
import Registration from '../../models/Registration.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';

const router = Router({ mergeParams: true });
router.use(requireAuth);

async function owned(req) {
  objectId.parse(req.params.eventId);
  const event = await Event.findOne({ _id: req.params.eventId, org: req.user.id });
  if (!event) {
    throw new ApiError(404, 'NOT_FOUND', 'Event not found.');
  }

  return event;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const event = await owned(req);
    const { page, limit, q, ticketCategoryId, from, to } = participantQuerySchema.parse(
      req.query,
    );
    const filter = { event: event._id, status: 'confirmed' };
    if (q) {
      filter.$or = ['fullName', 'email', 'phone'].map((key) => {
        return { [key]: { $regex: escapeRegex(q), $options: 'i' } };
      });
    }
    if (ticketCategoryId) {
      filter.ticketCategoryId = ticketCategoryId;
    }
    if (from || to) {
      filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    }
    const [items, total] = await Promise.all([
      Registration.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Registration.countDocuments(filter),
    ]);
    res.json({
      success: true,
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }),
);
router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const event = await owned(req);
    const headers = [
      'Registration ID',
      'Name',
      'Email',
      'Phone',
      'Ticket',
      'Registered at',
      ...event.formFields.map((f) => {
        return f.label;
      }),
    ];
    const escape = csvCell;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${event.slug}-participants.csv"`,
    );
    res.write('\ufeff' + headers.map(escape).join(',') + '\r\n');
    const cursor = Registration.find({ event: event._id, status: 'confirmed' })
      .lean()
      .cursor();
    for await (const row of cursor) {
      const fixed = [
        row.registrationId,
        row.fullName,
        row.email,
        row.phone,
        row.ticketCategoryName,
        row.createdAt?.toISOString(),
        ...event.formFields.map((f) => {
          return row.answers?.[f.key];
        }),
      ];
      if (!res.write(fixed.map(escape).join(',') + '\r\n')) {
        await new Promise((resolve) => {
          return res.once('drain', resolve);
        });
      }
    }
    res.end();
  }),
);
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    objectId.parse(req.params.id);
    const event = await owned(req);
    const registration = await Registration.findOne({
      _id: req.params.id,
      event: event._id,
    });
    if (!registration) {
      throw new ApiError(404, 'NOT_FOUND', 'Participant not found.');
    }
    res.json({ success: true, data: registration });
  }),
);
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    objectId.parse(req.params.id);
    const event = await owned(req);
    const row = await Registration.findOneAndDelete({
      _id: req.params.id,
      event: event._id,
      status: 'confirmed',
    });
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Participant not found.');
    }
    await Event.updateOne(
      { _id: event._id },
      {
        $inc: {
          totalRegistered: -1,
          'ticketCategories.$[ticket].registered': -1,
          __v: 1,
        },
      },
      { arrayFilters: [{ 'ticket._id': row.ticketCategoryId }] },
    );
    res.status(204).end();
  }),
);
export default router;
