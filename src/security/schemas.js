import { z } from 'zod';
import { plainTextError, credentialError } from './inputPolicy.js';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Enter a valid resource ID.');
export const text = (max = 500) => {
  return z
    .string()
    .superRefine((value, ctx) => {
      const message = plainTextError(value);
      if (message) {
        ctx.addIssue({ code: 'custom', message });
      }
    })
    .trim()
    .max(max);
};
export const email = text(254)
  .email('Please enter a valid email address.')
  .transform((v) => {
    return v.toLowerCase();
  });
export const phone = text(10).regex(
  /^[6-9][0-9]{9}$/,
  'Enter a valid Indian mobile number: 10 digits starting with 6, 7, 8 or 9.',
);
export const optionalEmail = z.union([z.literal(''), email]).optional();
export const optionalPhone = z.union([z.literal(''), phone]).optional();
export const httpUrl = text(2048)
  .url('Enter a complete HTTP or HTTPS URL.')
  .refine((v) => {
    try {
      const u = new URL(v);

      return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Only HTTP and HTTPS links without credentials are allowed.');
export const optionalUrl = z.union([z.literal(''), httpUrl]).optional();
export const calendarDate = text(10)
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid calendar date.')
  .refine((v) => {
    const d = new Date(v + 'T12:00:00Z');

    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Use a valid calendar date.');
export const instant = z
  .union([calendarDate, z.string().max(40).datetime({ offset: true })])
  .transform((v) => {
    return new Date(v);
  });
export const optionalInstant = z.preprocess((v) => {
  return v === '' ? undefined : v;
}, instant.optional());
export const clock = z
  .union([
    z.literal(''),
    text(5).regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use a valid time (HH:MM).'),
  ])
  .optional();
const maxSeats = 1_000_000;
const password = z
  .string()
  .refine((value) => {
    return !credentialError(value);
  }, 'Passwords cannot contain hidden control characters.')
  .min(12, 'Use at least 12 characters.')
  .max(72)
  .refine((v) => {
    return Buffer.byteLength(v, 'utf8') <= 72;
  }, 'Password must be at most 72 UTF-8 bytes.')
  .refine((v) => {
    return v.trim().length >= 12;
  }, 'Use at least 12 non-blank characters.');
export const registerSchema = z
  .object({
    name: text(100).min(2),
    email,
    phone,
    password,
    description: text(1000).optional(),
  })
  .strict();
export const loginSchema = z
  .object({
    email,
    password: z
      .string()
      .refine((value) => {
        return !credentialError(value);
      }, 'Passwords cannot contain hidden control characters.')
      .min(1)
      .max(72)
      .refine((v) => {
        return Buffer.byteLength(v, 'utf8') <= 72;
      }, 'Password is too long.'),
  })
  .strict();
export const profileSchema = registerSchema
  .omit({ email: true, password: true })
  .partial()
  .strict();
const venue = z
  .object({
    name: text(200).optional(),
    address: text(500).optional(),
    city: text(120).optional(),
    mapUrl: optionalUrl,
  })
  .strict();
const organizer = z
  .object({ name: text(100).optional(), email: optionalEmail, phone: optionalPhone })
  .strict();
const contact = z.object({ email: optionalEmail, phone: optionalPhone }).strict();
const eventShape = {
  name: text(140).min(2, 'Event name is required.'),
  description: text(5000).optional(),
  category: text(80).optional(),
  date: optionalInstant,
  startTime: clock,
  endTime: clock,
  mode: z.enum(['online', 'offline', 'hybrid']).optional(),
  venue: venue.optional(),
  onlineLink: optionalUrl,
  organizer: organizer.optional(),
  contact: contact.optional(),
};
export const eventCreateSchema = z
  .object(eventShape)
  .strict()
  .refine(
    (v) => {
      return !v.startTime || !v.endTime || v.endTime > v.startTime;
    },
    { message: 'End time must be later than start time.', path: ['endTime'] },
  );
export const eventUpdateSchema = z.object(eventShape).partial().strict();
const unique = (values) => {
  return new Set(values).size === values.length;
};
export const fieldKey = text(64)
  .regex(/^[a-z][a-z0-9-]*$/, 'Use letters, numbers, and hyphens for a field key.')
  .refine((v) => {
    return !['__proto__', 'constructor', 'prototype'].includes(v);
  }, 'This field key is reserved.');
const options = z
  .array(text(140).min(1))
  .max(50)
  .refine(unique, 'Options must be unique.');
const rules = z
  .object({
    minLength: z.number().int().min(0).max(2000).optional(),
    maxLength: z.number().int().min(1).max(2000).optional(),
    min: z.number().finite().min(-1e12).max(1e12).optional(),
    max: z.number().finite().min(-1e12).max(1e12).optional(),
  })
  .strict()
  .refine((v) => {
    return v.min == null || v.max == null || v.max >= v.min;
  }, 'Maximum must be at least the minimum.')
  .refine((v) => {
    return v.minLength == null || v.maxLength == null || v.maxLength >= v.minLength;
  }, 'Maximum length must be at least the minimum length.');
export const formFieldSchema = z
  .object({
    key: fieldKey,
    label: text(140).min(1),
    type: z.enum([
      'text',
      'textarea',
      'email',
      'phone',
      'number',
      'dropdown',
      'radio',
      'checkbox',
      'date',
    ]),
    required: z.boolean().default(false),
    placeholder: text(180).optional(),
    options: options.optional(),
    validation: rules.optional(),
    order: z.number().int().min(0).max(100).optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((v) => {
    return (
      !['dropdown', 'radio', 'checkbox'].includes(v.type) || Boolean(v.options?.length)
    );
  }, 'Choice fields need at least one option.');
export const formSchema = z
  .object({
    formFields: z
      .array(formFieldSchema)
      .min(1)
      .max(60)
      .refine((v) => {
        return (
          unique(
            v.map((f) => {
              return f.key;
            }),
          ) &&
          unique(
            v.map((f) => {
              return f.label.toLowerCase();
            }),
          )
        );
      }, 'Field keys and labels must be unique.')
      .refine((v) => {
        return v.some((f) => {
          return f.type === 'email' && f.required;
        });
      }, 'At least one required email field is needed.'),
  })
  .strict();
const imageUrl = text(1_500_000).refine((v) => {
  return (
    /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(v) ||
    (() => {
      try {
        const u = new URL(v);

        return (
          u.protocol === 'https:' &&
          u.hostname === 'res.cloudinary.com' &&
          !u.username &&
          !u.password
        );
      } catch {
        return false;
      }
    })()
  );
}, 'Use an image uploaded through this application.');
export const imageSchema = z
  .object({
    url: imageUrl,
    publicId: text(300).min(1),
    width: z.number().int().positive().max(20000).optional(),
    height: z.number().int().positive().max(20000).optional(),
    format: z.literal('webp').optional(),
    bytes: z
      .number()
      .int()
      .min(0)
      .max(5 * 1024 * 1024)
      .optional(),
    blurDataURL: text(20000)
      .regex(/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/)
      .optional(),
  })
  .strict();
const short = text(300).optional();
const long = text(5000).optional();
const sectionContents = {
  about: z.object({ text: long }).strict(),
  schedule: z
    .object({
      items: z
        .array(z.object({ time: clock, title: short, description: long }).strict())
        .max(60)
        .default([]),
    })
    .strict(),
  speakers: z
    .object({
      items: z
        .array(
          z
            .object({
              name: short,
              role: short,
              bio: long,
              photo: imageSchema.optional(),
            })
            .strict(),
        )
        .max(60)
        .default([]),
    })
    .strict(),
  sponsors: z
    .object({
      items: z
        .array(
          z
            .object({ name: short, url: optionalUrl, logo: imageSchema.optional() })
            .strict(),
        )
        .max(60)
        .default([]),
    })
    .strict(),
  venue: z
    .object({ address: text(500).optional(), notes: long, mapUrl: optionalUrl })
    .strict(),
  faqs: z
    .object({
      items: z
        .array(
          z
            .object({
              question: text(300).min(1, 'Enter a question for each FAQ item.'),
              answer: text(5000).min(1, 'Enter an answer for each FAQ item.'),
            })
            .strict(),
        )
        .max(60)
        .default([]),
    })
    .strict(),
  contact: z
    .object({ email: optionalEmail, phone: optionalPhone, website: optionalUrl })
    .strict(),
};
const section = z
  .object({
    id: text(100).min(1),
    type: z.enum([
      'about',
      'schedule',
      'speakers',
      'sponsors',
      'venue',
      'faqs',
      'contact',
    ]),
    enabled: z.boolean().default(true),
    order: z.number().int().min(0).max(100),
    title: text(200).min(1),
    content: z.record(z.string(), z.unknown()),
  })
  .superRefine((v, ctx) => {
    const result = sectionContents[v.type].safeParse(v.content);
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({ ...issue, path: ['content', ...issue.path] });
      }
    }
  });
const color = z.string().regex(/^#[a-f\d]{6}$/i, 'Choose a six-digit hex color.');
export const landingSchema = z
  .object({
    template: z.enum(['classic', 'modern']).default('classic'),
    theme: z
      .object({
        primaryColor: color.optional(),
        backgroundColor: color.optional(),
        textColor: color.optional(),
        fontFamily: z
          .enum([
            'Plus Jakarta Sans',
            'Arial',
            'Inter',
            'Poppins',
            'DM Sans',
            'Space Grotesk',
            'Playfair Display',
            'Georgia',
          ])
          .optional(),
        borderRadius: z.enum(['none', 'md', 'xl']).optional(),
      })
      .strict()
      .optional(),
    hero: z
      .object({
        heading: text(180).min(1),
        subheading: text(1000).optional(),
        ctaLabel: text(50).optional(),
        bannerImage: imageSchema.optional(),
      })
      .strict(),
    highlights: z.array(text(140)).max(8).default([]),
    sections: z
      .array(section)
      .max(30)
      .refine((v) => {
        return unique(
          v.map((s) => {
            return s.id;
          }),
        );
      }, 'Section identifiers must be unique.')
      .default([]),
  })
  .strict();
export const ticketSchema = z
  .object({
    ticketCategories: z
      .array(
        z.object({
          _id: objectId.optional(),
          name: text(100).min(1),
          description: text(1000).optional(),
          quantity: z.number().int().min(0).max(maxSeats),
          isActive: z.boolean().default(true),
        }),
      )
      .min(1)
      .max(50)
      .refine((v) => {
        return unique(
          v
            .filter((t) => {
              return t._id;
            })
            .map((t) => {
              return t._id;
            }),
        );
      }, 'Ticket IDs must be unique.'),
    maxRegistrations: z.number().int().min(1).max(maxSeats).nullable().optional(),
    registrationStart: instant.nullable().optional(),
    registrationEnd: instant.nullable().optional(),
  })
  .strict()
  .refine(
    (v) => {
      return (
        !v.registrationStart ||
        !v.registrationEnd ||
        v.registrationEnd >= v.registrationStart
      );
    },
    {
      message: 'Registration end must be on or after its start.',
      path: ['registrationEnd'],
    },
  );
const page = z.coerce.number().int().min(1).max(10000).default(1);
const limit = z.coerce.number().int().min(1).max(50).default(25);
export const paginationSchema = z.object({ page, limit }).strict();
export const eventQuerySchema = z
  .object({
    page,
    limit: limit.default(10),
    q: text(120).optional(),
    status: z.enum(['draft', 'published', 'unpublished', 'cancelled']).optional(),
  })
  .strict();
export const participantQuerySchema = z
  .object({
    page,
    limit,
    q: text(120).optional(),
    ticketCategoryId: objectId.optional(),
    from: instant.optional(),
    to: instant.optional(),
  })
  .strict()
  .refine((v) => {
    return !v.from || !v.to || v.to >= v.from;
  }, 'The end date must be on or after the start date.');
export const publicRegisterSchema = z
  .object({
    ticketCategoryId: objectId,
    answers: z.record(
      fieldKey,
      z.union([
        z.string().max(5000),
        z.number().finite(),
        z.array(z.string().max(140)).max(50),
      ]),
    ),
  })
  .strict();
export const slugSchema = text(100).regex(
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  'Invalid event link.',
);
export const registrationIdSchema = z
  .string()
  .regex(/^EVT-[A-Za-z0-9_-]{8,64}$/, 'Invalid registration reference.');
export const escapeRegex = (value) => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};
