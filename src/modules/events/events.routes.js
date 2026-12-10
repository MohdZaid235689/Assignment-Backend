import { Router } from 'express';
import { makeLandingTemplate } from '../../templates/landingTemplates.js';

import { z } from 'zod';
import Event from '../../models/Event.js';
import Registration from '../../models/Registration.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';
import { slugify } from '../../utils/slugify.js';
import { requireAuth } from '../../middleware/auth.js';
import { processAndUpload, removeAsset } from '../uploads/image.service.js';
import { upload, uploadLimit } from '../../security/uploads.js';
import {
  objectId,
  text,
  eventCreateSchema,
  eventUpdateSchema,
  eventQuerySchema,
  landingSchema,
  formSchema,
  ticketSchema,
  escapeRegex,
} from '../../security/schemas.js';
import { assertOwnedAssets } from '../../security/assets.js';

const router = Router();
router.use(requireAuth);
router.param('eventId', (req, _res, next, value) => {
  return objectId.safeParse(value).success
    ? next()
    : next(new ApiError(404, 'NOT_FOUND', 'Event not found.'));
});
const load = async (req) => {
  const event = await Event.findOne({ _id: req.params.eventId, org: req.user.id });
  if (!event) {
    throw new ApiError(404, 'NOT_FOUND', 'Event not found.');
  }

  return event;
};
const emailField = {
  key: 'email',
  label: 'Email',
  type: 'email',
  required: true,
  order: 1,
  isDefault: true,
};
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, q, status } = eventQuerySchema.parse(req.query);
    const filter = { org: req.user.id };
    if (status) {
      filter.status = status;
    }
    if (q) {
      filter.name = { $regex: escapeRegex(q), $options: 'i' };
    }
    const [items, total] = await Promise.all([
      Event.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Event.countDocuments(filter),
    ]);
    res.json({
      success: true,
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  }),
);
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = eventCreateSchema.parse(req.body);
    const base = slugify(body.name);
    let slug = base;
    let n = 2;
    while (await Event.exists({ slug })) {
      slug = `${base}-${n++}`;
    }
    const event = await Event.create({
      ...body,
      slug,
      org: req.user.id,
      organizer: body.organizer || {
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone,
      },
      contact: body.contact || { email: req.user.email, phone: req.user.phone },
      ticketCategories: [
        { name: 'General', description: 'General admission', quantity: 100 },
      ],
      formFields: [
        {
          key: 'full-name',
          label: 'Full name',
          type: 'text',
          required: true,
          order: 0,
          isDefault: true,
        },
        emailField,
        {
          key: 'phone',
          label: 'Phone',
          type: 'phone',
          required: false,
          order: 2,
          isDefault: true,
        },
      ],
      landingPage: makeLandingTemplate('classic', {
        ...body,
        organizer: body.organizer || req.user,
        contact: body.contact || { email: req.user.email, phone: req.user.phone },
      }),
    });
    res.status(201).json({ success: true, data: event });
  }),
);
router.get(
  '/:eventId',
  asyncHandler(async (req, res) => {
    return res.json({ success: true, data: await load(req) });
  }),
);
router.patch(
  '/:eventId',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const body = eventUpdateSchema.parse(req.body);
    if (event.status !== 'draft' && body.name && body.name !== event.name) {
      throw new ApiError(
        409,
        'SLUG_LOCKED',
        'Event names cannot change after publication.',
      );
    }
    const start = body.startTime ?? event.startTime;
    const end = body.endTime ?? event.endTime;
    if (start && end && end <= start) {
      throw new ApiError(400, 'INVALID_TIME', 'End time must be later than start time.', {
        endTime: 'End time must be later than start time.',
      });
    }
    Object.assign(event, body);
    await event.save();
    res.json({ success: true, data: event });
  }),
);
router.delete(
  '/:eventId',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    await Registration.deleteMany({ event: event.id });
    for (const asset of assetsOf(event)) {
      await removeAsset(asset.publicId, req.user.id);
    }
    await event.deleteOne();
    res.status(204).end();
  }),
);
router.put(
  '/:eventId/landing-page',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const body = landingSchema.parse(req.body);
    assertOwnedAssets(body, req.user);
    event.landingPage = body;
    await event.save();
    res.json({ success: true, data: event.landingPage });
  }),
);
router.patch(
  '/:eventId/landing-page/sections/reorder',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const { orderedIds } = z
      .object({ orderedIds: z.array(text(100).min(1)).max(30) })
      .strict()
      .parse(req.body);
    if (
      orderedIds.length !== event.landingPage.sections.length ||
      new Set(orderedIds).size !== orderedIds.length ||
      orderedIds.some((id) => {
        return !event.landingPage.sections.some((s) => {
          return s.id === id;
        });
      })
    ) {
      throw new ApiError(
        400,
        'INVALID_ORDER',
        'Section order must include every section exactly once.',
      );
    }
    event.landingPage.sections
      .sort((a, b) => {
        return orderedIds.indexOf(a.id) - orderedIds.indexOf(b.id);
      })
      .forEach((s, i) => {
        return (s.order = i);
      });
    await event.save();
    res.json({ success: true, data: event.landingPage.sections });
  }),
);
router.put(
  '/:eventId/form',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const body = formSchema.parse(req.body);
    event.formFields = body.formFields;
    await event.save();
    res.json({ success: true, data: event.formFields });
  }),
);
router.put(
  '/:eventId/tickets',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const body = ticketSchema.parse(req.body);
    for (const incoming of body.ticketCategories) {
      const current = incoming._id ? event.ticketCategories.id(incoming._id) : null;
      if (incoming._id && !current) {
        throw new ApiError(
          400,
          'INVALID_TICKET',
          'This ticket does not belong to this event.',
        );
      }
      if (current && incoming.quantity < current.registered) {
        throw new ApiError(
          409,
          'BELOW_REGISTERED',
          `Quantity for ${current.name} cannot be below its registered count.`,
        );
      }
    }
    if (
      event.ticketCategories.some((t) => {
        return (
          t.registered > 0 &&
          !body.ticketCategories.some((incoming) => {
            return incoming._id === t.id;
          })
        );
      })
    ) {
      throw new ApiError(
        409,
        'REGISTERED_TICKET',
        'Deactivate a ticket with registrations instead of removing it.',
      );
    }
    if (body.maxRegistrations != null && body.maxRegistrations < event.totalRegistered) {
      throw new ApiError(
        409,
        'BELOW_REGISTERED',
        'The event limit cannot be below existing registrations.',
      );
    }
    event.ticketCategories = body.ticketCategories.map((t) => {
      return {
        ...t,
        registered: t._id ? event.ticketCategories.id(t._id)?.registered || 0 : 0,
      };
    });
    event.maxRegistrations = body.maxRegistrations ?? null;
    event.registrationStart = body.registrationStart ?? null;
    event.registrationEnd = body.registrationEnd ?? null;
    await event.save();
    res.json({
      success: true,
      data: {
        ticketCategories: event.ticketCategories,
        maxRegistrations: event.maxRegistrations,
        registrationStart: event.registrationStart,
        registrationEnd: event.registrationEnd,
      },
    });
  }),
);
router.post(
  '/:eventId/status',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const { action } = z
      .object({ action: z.enum(['publish', 'unpublish', 'cancel']) })
      .strict()
      .parse(req.body);
    if (action === 'publish') {
      if (event.takedownReason) {
        throw new ApiError(
          403,
          'PLATFORM_TAKEDOWN',
          'This event was taken down by the platform. Contact the platform administrator.',
        );
      }
      const reasons = [];
      if (!event.name || !event.date) {
        reasons.push('Add event name and date');
      }
      if (!event.landingPage?.hero?.heading) {
        reasons.push('Add a hero heading');
      }
      if (
        !event.ticketCategories.some((t) => {
          return t.isActive;
        })
      ) {
        reasons.push('Add an active ticket');
      }
      if (
        !event.formFields.some((f) => {
          return f.type === 'email' && f.required;
        })
      ) {
        reasons.push('Add a required email field');
      }
      if (reasons.length) {
        throw new ApiError(
          400,
          'NOT_READY',
          'Complete the checklist before publishing.',
          { reasons },
        );
      }
      landingSchema.parse(event.landingPage.toObject());
      formSchema.parse({
        formFields: event.formFields.map((f) => {
          return f.toObject();
        }),
      });
      assertOwnedAssets(event.landingPage, req.user);
    }
    event.status = {
      publish: 'published',
      unpublish: 'unpublished',
      cancel: 'cancelled',
    }[action];
    await event.save();
    res.json({ success: true, data: event });
  }),
);
router.post(
  '/:eventId/registration/:action',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    if (!['close', 'open'].includes(req.params.action)) {
      throw new ApiError(404, 'NOT_FOUND', 'Not found');
    }
    event.registrationsClosed = req.params.action === 'close';
    await event.save();
    res.json({ success: true, data: { registrationsClosed: event.registrationsClosed } });
  }),
);
router.get(
  '/:eventId/stats',
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const perCategory = event.ticketCategories.map((t) => {
      return {
        id: t.id,
        name: t.name,
        registered: t.registered,
        quantity: t.quantity,
        remaining: t.isActive ? Math.max(0, t.quantity - t.registered) : 0,
      };
    });
    const ticketSeats = perCategory.reduce((sum, t) => {
      return sum + t.remaining;
    }, 0);
    const seatsRemaining = Math.max(
      0,
      Math.min(
        ticketSeats,
        event.maxRegistrations == null
          ? ticketSeats
          : event.maxRegistrations - event.totalRegistered,
      ),
    );
    res.json({
      success: true,
      data: { total: event.totalRegistered, seatsRemaining, perCategory, daily: [] },
    });
  }),
);
router.post(
  '/:eventId/:imageKind(banner|logo)',
  uploadLimit,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const event = await load(req);
    const asset = await processAndUpload(req.file, {
      kind: req.params.imageKind === 'logo' ? 'eventLogo' : 'banner',
      orgId: req.user.id,
    });
    const old = event[req.params.imageKind];
    event[req.params.imageKind] = asset;
    await event.save();
    await removeAsset(old?.publicId, req.user.id);
    res.json({ success: true, data: asset });
  }),
);

function assetsOf(event) {
  const list = [
    event.banner,
    event.logo,
    event.landingPage?.hero?.bannerImage,
    ...(event.gallery || []),
  ];
  for (const s of event.landingPage?.sections || []) {
    for (const item of s.content?.items || []) {
      list.push(item.photo, item.logo);
    }
  }

  return list.filter(Boolean);
}

export default router;
