import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as schema from '../src/security/schemas.js';
import { makeLandingTemplate } from '../src/templates/landingTemplates.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const email = 'events@example.com';
const phone = '9876543210';
const event = {
  name: 'Research & Community',
  description: 'A community event.',
  category: 'Education',
  date: '2026-12-20',
  startTime: '10:00',
  endTime: '13:00',
  mode: 'hybrid',
  onlineLink: 'https://example.com/join',
  venue: {
    name: 'Community Hall',
    address: 'Central Road',
    city: 'Noida',
    mapUrl: 'https://maps.google.com/',
  },
  organizer: { name: 'Organizing Team', email, phone },
  contact: { email, phone },
};
test('phone input requires exactly ten ASCII digits on the server', () => {
  assert.equal(schema.phone.safeParse('9876543210').success, true);
  for (const value of [
    '123',
    '123456789',
    '12345678901',
    '0000000000',
    '1234567890',
    '5000000000',
    '+919876543210',
    '98765 43210',
    '987654321a',
    '१२३४५६७८९०',
  ]) {
    assert.equal(schema.phone.safeParse(value).success, false);
    assert.equal(schema.profileSchema.safeParse({ phone: value }).success, false);
  }
});

function stringPaths(value, path = []) {
  if (typeof value === 'string') {
    return [path];
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => {
      return stringPaths(child, [...path, key]);
    });
  }

  return [];
}

test('every string slot across input schema families rejects tag/control payloads server-side', () => {
  const landing = makeLandingTemplate('classic', event);
  landing.sections.find((s) => {
    return s.type === 'speakers';
  }).content.items = [
    {
      name: 'Alex Rivera',
      role: 'Host',
      bio: 'Community organizer',
      photo: {
        url: 'data:image/webp;base64,AAAA',
        publicId: 'local/organization/speaker',
        format: 'webp',
        blurDataURL: 'data:image/webp;base64,AAAA',
      },
    },
  ];
  landing.sections.find((s) => {
    return s.type === 'sponsors';
  }).content.items = [
    {
      name: 'Local partner',
      url: 'https://example.com',
      logo: {
        url: 'data:image/webp;base64,AAAA',
        publicId: 'local/organization/sponsor',
      },
    },
  ];
  landing.highlights = ['Free admission'];
  const formFields = [
    'text',
    'textarea',
    'email',
    'phone',
    'number',
    'dropdown',
    'radio',
    'checkbox',
    'date',
  ].map((type, index) => {
    return {
      key: `field-${index}`,
      label: `Question ${index}`,
      type,
      required: type === 'email',
      placeholder: 'Enter your response',
      options: ['dropdown', 'radio', 'checkbox'].includes(type)
        ? ['First', 'Second']
        : [],
    };
  });
  const samples = [
    [
      'signup',
      schema.registerSchema,
      {
        name: 'Organization',
        email,
        phone,
        password: 'Strong passphrase with symbols <>',
        description: 'Community organization',
      },
    ],
    ['login', schema.loginSchema, { email, password: 'Existing password' }],
    [
      'profile',
      schema.profileSchema,
      { name: 'Organization', phone, description: 'Community organization' },
    ],
    ['create', schema.eventCreateSchema, event],
    ['update', schema.eventUpdateSchema, event],
    ['landing', schema.landingSchema, landing],
    ['form', schema.formSchema, { formFields }],
    [
      'tickets',
      schema.ticketSchema,
      {
        ticketCategories: [
          {
            _id: '507f1f77bcf86cd799439011',
            name: 'General',
            description: 'Free admission',
            quantity: 100,
            isActive: true,
          },
        ],
        registrationStart: '2026-12-01T00:00:00Z',
        registrationEnd: '2026-12-20T00:00:00Z',
      },
    ],
    ['event query', schema.eventQuerySchema, { q: 'Community', status: 'published' }],
    [
      'participant query',
      schema.participantQuerySchema,
      {
        q: 'Alex',
        ticketCategoryId: '507f1f77bcf86cd799439011',
        from: '2026-12-01',
        to: '2026-12-20',
      },
    ],
  ];
  let tested = 0;
  for (const [name, validator, sample] of samples) {
    assert.equal(validator.safeParse(sample).success, true, `${name} baseline`);
    for (const path of stringPaths(sample)) {
      if (path.at(-1) === 'password') {
        continue;
      }
      for (const attack of [
        '<script>alert(1)</script>',
        '&#60;img src=x onerror=alert(1)&#62;',
        '\u000Bhidden',
      ]) {
        const body = structuredClone(sample);
        let ref = body;
        for (const key of path.slice(0, -1)) {
          ref = ref[key];
        }
        ref[path.at(-1)] = attack;
        assert.equal(
          validator.safeParse(body).success,
          false,
          `${name}.${path.join('.')} must reject payload`,
        );
        tested++;
      }
    }
  }
  assert.ok(tested > 300, `Expected broad leaf coverage, checked ${tested} mutations`);
});

test('FAQ content and malicious field errors return meaningful validation failures', () => {
  const landing = makeLandingTemplate('classic', event);
  const faq = landing.sections.find((section) => {
    return section.type === 'faqs';
  });
  for (const item of [
    { question: '', answer: 'Answer' },
    { question: 'Question', answer: '' },
    { question: '<script>bad</script>', answer: 'Answer' },
    { question: 'Question', answer: '<iframe src=x>' },
  ]) {
    faq.content.items = [item];
    const result = schema.landingSchema.safeParse(landing);
    assert.equal(result.success, false);
    let body;
    let status;
    errorHandler(
      result.error,
      { requestId: 'test' },
      {
        status(value) {
          status = value;

          return this;
        },
        json(value) {
          body = value;
        },
      },
      () => {},
    );
    assert.equal(status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.ok(body.error.details.sections);
    assert.notEqual(body.error.message, 'Please check the submitted information.');
  }
});

test('credential controls are rejected while punctuation and markup-like password symbols remain valid', () => {
  for (const password of ['Valid passphrase\u0000hidden', 'Valid passphrase\nnewline']) {
    assert.equal(
      schema.registerSchema.safeParse({ name: 'Organization', email, phone, password })
        .success,
      false,
    );
    assert.equal(schema.loginSchema.safeParse({ email, password }).success, false);
  }
  assert.equal(
    schema.registerSchema.safeParse({
      name: 'Organization',
      email,
      phone,
      password: 'Symbols <script> & quotes are valid',
    }).success,
    true,
  );
});

test('admin reasons and upload metadata also enforce the input policy', async () => {
  process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/input-tests';
  process.env.JWT_SECRET ||= 'input-tests-only-not-a-production-key';
  const { default: admin } = await import('../src/modules/admin/admin.routes.js');
  const { default: uploads } = await import('../src/modules/uploads/uploads.routes.js');
  const last = (router, path) => {
    return router.stack
      .find((layer) => {
        return layer.route?.path === path;
      })
      .route.stack.at(-1).handle;
  };
  const next = (error) => {
    throw error;
  };
  await assert.rejects(
    last(admin, '/events/:id/takedown')(
      {
        params: { id: '507f1f77bcf86cd799439011' },
        body: { reason: '<script>bad</script>' },
      },
      {},
      next,
    ),
    (error) => {
      return error.name === 'ZodError';
    },
  );
  await assert.rejects(
    last(uploads, '/image')(
      {
        user: { id: '507f1f77bcf86cd799439011' },
        body: { kind: 'banner', unexpected: 'field' },
      },
      {},
      next,
    ),
    (error) => {
      return error.name === 'ZodError';
    },
  );
});
