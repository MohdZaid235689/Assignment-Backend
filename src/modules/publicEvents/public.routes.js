import { Router } from 'express';
import mongoose from 'mongoose';
import { nanoid } from 'nanoid';
import Event from '../../models/Event.js';
import Registration from '../../models/Registration.js';
import Organization from '../../models/Organization.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendRegistrationConfirmation } from '../../emails/registrationConfirmation.js';
import { sessionUser } from '../../middleware/auth.js';
import { rateLimit } from 'express-rate-limit';
import {
  publicRegisterSchema,
  slugSchema,
  registrationIdSchema,
} from '../../security/schemas.js';
import {
  validateAnswers,
  isPersonalNameField,
  validPersonalName,
} from '../../security/answers.js';
import {
  cookieOptions,
  receiptCookie,
  signReceipt,
  verifyReceipt,
} from '../../security/tokens.js';

const router = Router();
const registerLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many registration attempts. Please try again shortly.',
    },
  },
});
export function closeReason(event, now = new Date()) {
  if (event.status !== 'published' || event.registrationsClosed) {
    return 'closed';
  }
  if (event.registrationStart && now < event.registrationStart) {
    return 'not_started';
  }
  if (event.registrationEnd && now > event.registrationEnd) {
    return 'ended';
  }
  if (event.maxRegistrations != null && event.totalRegistered >= event.maxRegistrations) {
    return 'sold_out';
  }
  if (
    !event.ticketCategories.some((t) => {
      return t.isActive && t.registered < t.quantity;
    })
  ) {
    return 'sold_out';
  }

  return null;
}

async function publishedEvent(slug) {
  const event = await Event.findOne({ slug: slugSchema.parse(slug) });
  if (
    !event ||
    !event.org ||
    !(await Organization.exists({ _id: event.org, isActive: true }))
  ) {
    throw new ApiError(404, 'NOT_FOUND', 'Event not found.');
  }

  return event;
}

router.get(
  '/events/:slug',
  asyncHandler(async (req, res) => {
    const event = await publishedEvent(req.params.slug);
    if (event.status === 'cancelled') {
      throw new ApiError(410, 'EVENT_CANCELLED', 'This event has been cancelled.');
    }
    if (event.status !== 'published') {
      throw new ApiError(404, 'NOT_FOUND', 'Event not found.');
    }
    const data = event.toObject();
    data.ticketCategories = data.ticketCategories.map((t) => {
      return { ...t, remaining: Math.max(0, t.quantity - t.registered) };
    });
    data.closedReason = closeReason(event);
    data.registrationOpen = !data.closedReason;
    for (const key of ['org', '__v', 'totalRegistered', 'takedownReason']) {
      delete data[key];
    }
    res.set('Cache-Control', 'no-store').json({ success: true, data });
  }),
);
router.post(
  '/events/:slug/register',
  registerLimit,
  asyncHandler(async (req, res) => {
    const { ticketCategoryId, answers } = publicRegisterSchema.parse(req.body);
    const event = await publishedEvent(req.params.slug);
    const reason = closeReason(event);
    if (reason) {
      throw new ApiError(
        409,
        reason === 'sold_out' ? 'SOLD_OUT' : 'REGISTRATION_CLOSED',
        reason === 'sold_out'
          ? 'This event is sold out.'
          : 'Registration is currently closed.',
      );
    }
    const category = event.ticketCategories.id(ticketCategoryId);
    if (!category?.isActive) {
      throw new ApiError(409, 'SOLD_OUT', 'This ticket is no longer available.');
    }
    const fields = event.formFields;
    const clean = validateAnswers(fields, answers);
    const emailField =
      fields.find((f) => {
        return f.type === 'email' && f.required;
      }) ||
      fields.find((f) => {
        return f.type === 'email';
      });
    const email = clean[emailField?.key];
    if (!email) {
      throw new ApiError(400, 'EMAIL_REQUIRED', 'An email address is required.');
    }
    const categoryObjectId = new mongoose.Types.ObjectId(ticketCategoryId);
    const now = new Date();
    // Recheck closing dates and manual closure in the same write that reserves the seat.
    const current = await Event.findOneAndUpdate(
      {
        _id: event._id,
        status: 'published',
        registrationsClosed: { $ne: true },
        $and: [
          { $or: [{ registrationStart: null }, { registrationStart: { $lte: now } }] },
          { $or: [{ registrationEnd: null }, { registrationEnd: { $gte: now } }] },
        ],
        ticketCategories: { $elemMatch: { _id: categoryObjectId, isActive: true } },
        $expr: {
          $and: [
            {
              $lt: [
                {
                  $getField: {
                    field: 'registered',
                    input: {
                      $first: {
                        $filter: {
                          input: '$ticketCategories',
                          as: 'ticket',
                          cond: { $eq: ['$$ticket._id', categoryObjectId] },
                        },
                      },
                    },
                  },
                },
                {
                  $getField: {
                    field: 'quantity',
                    input: {
                      $first: {
                        $filter: {
                          input: '$ticketCategories',
                          as: 'ticket',
                          cond: { $eq: ['$$ticket._id', categoryObjectId] },
                        },
                      },
                    },
                  },
                },
              ],
            },
            {
              $or: [
                { $eq: [{ $ifNull: ['$maxRegistrations', null] }, null] },
                { $lt: ['$totalRegistered', '$maxRegistrations'] },
              ],
            },
          ],
        },
      },
      { $inc: { 'ticketCategories.$.registered': 1, totalRegistered: 1, __v: 1 } },
      { new: true },
    );
    if (!current) {
      throw new ApiError(
        409,
        'REGISTRATION_UNAVAILABLE',
        'Availability changed. Refresh the page and check the current registration status.',
      );
    }
    try {
      const fullNameField = fields.find(isPersonalNameField);
      const phoneField = fields.find((f) => {
        return f.type === 'phone';
      });
      const registration = await Registration.create({
        event: event._id,
        org: event.org,
        registrationId: `EVT-${nanoid(16).toUpperCase()}`,
        ticketCategoryId: category._id,
        ticketCategoryName: category.name,
        answers: clean,
        fullName: fullNameField ? clean[fullNameField.key] : 'Guest',
        email,
        phone: phoneField ? clean[phoneField.key] : undefined,
      });
      sendRegistrationConfirmation(registration, event)
        .then(async (sent) => {
          if (sent) {
            await Registration.updateOne({ _id: registration._id }, { emailSent: true });
          }
        })
        .catch(() => {
          return console.error(JSON.stringify({ event: 'registration_email_failed' }));
        });
      res
        .cookie(
          receiptCookie(registration.registrationId),
          signReceipt(registration.registrationId),
          { ...cookieOptions, maxAge: 864e5 },
        )
        .status(201)
        .json({ success: true, data: { registrationId: registration.registrationId } });
    } catch (error) {
      await Event.updateOne(
        { _id: event._id },
        {
          $inc: {
            'ticketCategories.$[ticket].registered': -1,
            totalRegistered: -1,
            __v: 1,
          },
        },
        { arrayFilters: [{ 'ticket._id': category._id }] },
      );
      if (error.code === 11000) {
        throw new ApiError(
          409,
          'ALREADY_REGISTERED',
          'This email is already registered for the event.',
        );
      }
      throw error;
    }
  }),
);
router.get(
  '/registrations/:registrationId',
  asyncHandler(async (req, res) => {
    const id = registrationIdSchema.parse(req.params.registrationId);
    const filter = { registrationId: id, status: 'confirmed' };
    if (!verifyReceipt(req.cookies?.[receiptCookie(id)], id)) {
      let owner;
      try {
        owner = await sessionUser(req.cookies?.gatherly_token);
      } catch {
        throw new ApiError(
          403,
          'CONFIRMATION_PRIVATE',
          'Open this confirmation in the browser used to register, or contact the organizer.',
        );
      }
      filter.org = owner._id;
    }
    const registration = await Registration.findOne(filter).populate(
      'event',
      'name slug date startTime endTime mode venue onlineLink banner',
    );
    if (!registration || !registration.event) {
      throw new ApiError(404, 'NOT_FOUND', 'Registration not found.');
    }
    res.set('Cache-Control', 'no-store').json({
      success: true,
      data: {
        registrationId: registration.registrationId,
        fullName: validPersonalName(registration.fullName)
          ? registration.fullName
          : undefined,
        email: registration.email,
        emailSent: Boolean(registration.emailSent),
        ticketCategoryName: registration.ticketCategoryName,
        event: registration.event,
      },
    });
  }),
);
export default router;
