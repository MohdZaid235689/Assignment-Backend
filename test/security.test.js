import assert from 'node:assert/strict';
import { test } from 'node:test';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';

process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/security-tests';
process.env.JWT_SECRET ||= 'security-tests-only-not-a-production-key';
const schemas = await import('../src/security/schemas.js');
const { validateAnswers } = await import('../src/security/answers.js');
const { csrfGuard, inputEnvelope } = await import('../src/security/request.js');
const { assertOwnedAssets } = await import('../src/security/assets.js');
const { signSession, verifySession, signReceipt, verifyReceipt, receiptCookie } =
  await import('../src/security/tokens.js');
const { requireRole, sessionUser } = await import('../src/middleware/auth.js');
const { default: Organization } = await import('../src/models/Organization.js');
const { default: Event } = await import('../src/models/Event.js');
const { default: Registration } = await import('../src/models/Registration.js');
const { default: publicRouter } =
  await import('../src/modules/publicEvents/public.routes.js');
const { processAndUpload } = await import('../src/modules/uploads/image.service.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');
const { env } = await import('../src/config/env.js');
const org = '507f1f77bcf86cd799439011';
const other = '507f1f77bcf86cd799439012';

function middleware(fn, req) {
  let result;
  fn(req, {}, (error) => {
    result = error;
  });

  return result;
}

const fields = [
  { key: 'email', label: 'Email', type: 'email', required: true },
  {
    key: 'name',
    label: 'Name',
    type: 'text',
    required: true,
    validation: { maxLength: 30 },
  },
  {
    key: 'topics',
    label: 'Topics',
    type: 'checkbox',
    required: true,
    options: ['Design', 'Engineering'],
  },
  { key: 'age', label: 'Age', type: 'number', validation: { min: 18, max: 90 } },
  { key: 'date', label: 'Date', type: 'date' },
];

test('request validation rejects operators, prototype keys, deep nesting and untrusted origins', () => {
  assert.ok(middleware(inputEnvelope, { query: { $where: 'code' }, body: {} }));
  assert.ok(
    middleware(inputEnvelope, {
      query: {},
      body: JSON.parse('{"__proto__":{"polluted":true}}'),
    }),
  );
  let nested = {};
  for (let i = 0; i < 23; i++) {
    nested = { nested };
  }
  assert.ok(middleware(inputEnvelope, { query: {}, body: nested }));
  const req = (origin, header) => {
    return {
      method: 'POST',
      get: (key) => {
        return key === 'origin' ? origin : header;
      },
    };
  };
  assert.ok(
    middleware(csrfGuard, req(new URL(env.CLIENT_URL).origin, '1')) === undefined,
  );
  assert.equal(middleware(csrfGuard, req('https://attacker.example', '1')).status, 403);
  assert.equal(
    middleware(csrfGuard, req(new URL(env.CLIENT_URL).origin, undefined)).status,
    403,
  );
  assert.equal(
    middleware(csrfGuard, req(new URL(env.CLIENT_URL).origin + '.attacker.example', '1'))
      .status,
    403,
  );
  assert.equal(middleware(csrfGuard, req(undefined, '1')), undefined);
});

test('schema families reject malformed inputs and unauthorized fields', () => {
  assert.equal(
    schemas.eventQuerySchema.safeParse({ status: { $ne: 'draft' } }).success,
    false,
  );
  assert.equal(schemas.eventQuerySchema.safeParse({ page: '-1' }).success, false);
  assert.equal(
    schemas.participantQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-09' })
      .success,
    false,
  );
  assert.equal(
    schemas.eventCreateSchema.safeParse({
      name: 'Meetup',
      startTime: '18:00',
      endTime: '09:00',
    }).success,
    false,
  );
  assert.equal(
    schemas.eventCreateSchema.safeParse({
      name: 'Meetup',
      onlineLink: 'javascript:alert(1)',
    }).success,
    false,
  );
  assert.equal(
    schemas.eventUpdateSchema.safeParse({ org: other, role: 'admin' }).success,
    false,
  );
  assert.equal(
    schemas.registerSchema.safeParse({
      name: 'Org',
      email: 'a@example.com',
      phone: '9876543210',
      password: 'short',
    }).success,
    false,
  );
  assert.equal(
    schemas.registerSchema.safeParse({
      name: 'Org',
      email: 'a@example.com',
      phone: '9876543210',
      password: 'long passphrase, unicode ✓',
      role: 'admin',
    }).success,
    false,
  );
  assert.equal(
    schemas.registerSchema.parse({
      name: '测试组织',
      email: ' A@EXAMPLE.COM ',
      phone: '9876543210',
      password: 'long passphrase, unicode ✓',
    }).email,
    'a@example.com',
  );
  for (const date of ['2026-02-30', 'not-a-date', '2026-13-02']) {
    assert.equal(schemas.calendarDate.safeParse(date).success, false);
  }
  assert.equal(
    schemas.formSchema.safeParse({
      formFields: [{ key: 'constructor', label: 'Name', type: 'text' }],
    }).success,
    false,
  );
  assert.equal(
    schemas.formSchema.safeParse({
      formFields: [
        { key: 'email', label: 'Email', type: 'email', required: true },
        { key: 'choice', label: 'Choice', type: 'radio', options: ['One', 'One'] },
      ],
    }).success,
    false,
  );
  assert.equal(
    schemas.ticketSchema.safeParse({
      ticketCategories: [{ name: 'General', quantity: -1 }],
    }).success,
    false,
  );
  const literal = '.*(a|b)[x]';
  assert.equal(new RegExp(schemas.escapeRegex(literal)).test(literal), true);
  assert.equal(new RegExp(schemas.escapeRegex(literal)).test('anything'), false);
});

test('human-facing schema fields and dynamic answers reject tags and hidden controls without stripping valid punctuation', () => {
  for (const value of [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '&lt;script&gt;hello&lt;/script&gt;',
    '&#x3c;img src=x&#x3e;',
    'text\u0000hidden',
    'name\u202Ehidden',
  ]) {
    assert.equal(schemas.eventCreateSchema.safeParse({ name: value }).success, false);
    assert.equal(
      schemas.registerSchema.safeParse({
        name: value,
        email: 'a@example.com',
        phone: '9876543210',
        password: 'A valid passphrase!',
      }).success,
      false,
    );
    assert.equal(
      schemas.formSchema.safeParse({
        formFields: [
          { key: 'email', label: 'Email', type: 'email', required: true },
          { key: 'notes', label: value, type: 'textarea' },
        ],
      }).success,
      false,
    );
    assert.throws(
      () => {
        return validateAnswers([{ key: 'notes', label: 'Notes', type: 'textarea' }], {
          notes: value,
        });
      },
      (error) => {
        return error.status === 400;
      },
    );
  }
  assert.equal(
    schemas.eventCreateSchema.safeParse({
      name: 'Research & Design — 2026',
      description: 'Compare 2 < 3; meet O’Connor & friends.',
    }).success,
    true,
  );
  // Passwords are credentials, not human-facing HTML content: do not damage their entropy.
  assert.equal(
    schemas.registerSchema.safeParse({
      name: 'Organization',
      email: 'a@example.com',
      phone: '9876543210',
      password: 'pass <script> & more symbols',
    }).success,
    true,
  );
});

test('dynamic answers enforce types, ranges, choice membership, lengths and required whitespace', () => {
  const valid = {
    email: 'USER@EXAMPLE.COM',
    name: 'Alice',
    topics: ['Design'],
    age: '21',
    date: '2026-12-10',
  };
  assert.equal(validateAnswers(fields, valid).email, 'user@example.com');
  for (const change of [
    { name: '   ' },
    { name: 'x'.repeat(31) },
    { topics: [] },
    { topics: ['Injected'] },
    { email: ['user@example.com'] },
    { age: '0x20' },
    { age: '17' },
    { age: {} },
    { date: '2026-02-30' },
    { unexpected: 'field' },
  ]) {
    assert.throws(
      () => {
        return validateAnswers(fields, { ...valid, ...change });
      },
      (error) => {
        return error.status === 400;
      },
    );
  }
});

test('personal names reject markup and code while supporting international names', () => {
  const nameFields = [
    { key: 'full-name', label: 'Full name', type: 'text', required: true },
  ];
  for (const name of [
    '<script>hello</script>',
    '<img src=x onerror=alert(1)>',
    '&#60;script&#62;',
    '12345',
    'hello@example.com',
    'Alice\nSmith',
    'A',
    'x'.repeat(101),
  ]) {
    assert.throws(
      () => {
        return validateAnswers(nameFields, { 'full-name': name });
      },
      (error) => {
        return error.status === 400 && Boolean(error.details?.['full-name']);
      },
    );
  }
  for (const name of [
    'Mohd Zaid',
    'O’Connor',
    'Anne-Marie',
    'José García',
    'मोहम्मद ज़ैद',
    '李明',
    'A. Rahman',
  ]) {
    assert.equal(validateAnswers(nameFields, { 'full-name': name })['full-name'], name);
  }
  assert.throws(
    () => {
      return validateAnswers([{ key: 'notes', label: 'Notes', type: 'textarea' }], {
        notes: '<script>literal code</script>',
      });
    },
    (error) => {
      return error.status === 400;
    },
  );
  assert.equal(
    validateAnswers([{ key: 'notes', label: 'Notes', type: 'textarea' }], {
      notes: 'Compare 2 < 3 and 5 > 4.',
    }).notes,
    'Compare 2 < 3 and 5 > 4.',
  );
});

test('registration rejects the screenshot name before reserving a seat or inserting a record', async () => {
  const previous = [
    Event.findOne,
    Organization.exists,
    Event.findOneAndUpdate,
    Registration.create,
  ];
  let writes = 0;
  const event = new Event({
    org,
    name: 'Event',
    slug: 'event',
    status: 'published',
    ticketCategories: [{ name: 'General', quantity: 2 }],
    formFields: [
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'full-name', label: 'Full name', type: 'text', required: true },
    ],
  });
  const handler = publicRouter.stack
    .find((layer) => {
      return layer.route?.path === '/events/:slug/register';
    })
    .route.stack.at(-1).handle;
  try {
    Event.findOne = async () => {
      return event;
    };
    Organization.exists = async () => {
      return true;
    };
    Event.findOneAndUpdate = Registration.create = async () => {
      writes++;
      throw new Error('Unexpected write');
    };
    await assert.rejects(
      handler(
        {
          params: { slug: 'event' },
          body: {
            ticketCategoryId: event.ticketCategories[0].id,
            answers: { email: 'test@example.com', 'full-name': '<script>hello</script>' },
          },
        },
        {},
        (error) => {
          throw error;
        },
      ),
      (error) => {
        return error.status === 400 && Boolean(error.details?.['full-name']);
      },
    );
    assert.equal(writes, 0);
  } finally {
    [Event.findOne, Organization.exists, Event.findOneAndUpdate, Registration.create] =
      previous;
  }
});

test('landing schema and cloud asset ownership prevent executable URLs and foreign deletion references', () => {
  const landing = {
    hero: { heading: 'Event' },
    highlights: ['Repeat', 'Repeat'],
    sections: [],
  };
  assert.equal(schemas.landingSchema.safeParse(landing).success, true);
  assert.equal(
    schemas.landingSchema.safeParse({
      ...landing,
      theme: { primaryColor: 'url(javascript:alert(1))' },
    }).success,
    false,
  );
  assert.equal(
    schemas.landingSchema.safeParse({
      ...landing,
      sections: [
        {
          id: 'one',
          type: 'contact',
          enabled: true,
          order: 0,
          title: 'Contact',
          content: { website: 'javascript:alert(1)' },
        },
      ],
    }).success,
    false,
  );
  assert.equal(
    schemas.imageSchema.safeParse({
      url: 'data:image/svg+xml,<svg/>',
      publicId: `local/${org}/x`,
    }).success,
    false,
  );
  assert.throws(
    () => {
      return assertOwnedAssets(
        { hero: { bannerImage: { publicId: `events-platform/${other}/hero/image` } } },
        { id: org },
      );
    },
    (error) => {
      return error.status === 403;
    },
  );
  assert.doesNotThrow(() => {
    return assertOwnedAssets(
      { hero: { bannerImage: { publicId: `events-platform/${org}/hero/image` } } },
      { id: org },
    );
  });
});

test('session tokens constrain algorithms and are invalid after logout version changes', async () => {
  const user = new Organization({
    _id: org,
    name: 'Org',
    email: 'user@example.com',
    phone: '+14155550123',
    passwordHash: 'not-a-real-credential',
    sessionVersion: 2,
  });
  const token = signSession(user);
  assert.equal(verifySession(token).v, 2);
  assert.throws(() => {
    return verifySession(jwt.sign({ sub: org }, '', { algorithm: 'none' }));
  });
  const original = Organization.findById;
  try {
    Organization.findById = async () => {
      return user;
    };
    assert.equal((await sessionUser(token)).id, org);
    user.sessionVersion = 3;
    await assert.rejects(sessionUser(token));
    user.sessionVersion = 2;
    user.isActive = false;
    await assert.rejects(sessionUser(token));
  } finally {
    Organization.findById = original;
  }
  assert.equal(middleware(requireRole('admin'), { user: { role: 'org' } }).status, 403);
  assert.equal(middleware(requireRole('admin'), { user: { role: 'admin' } }), undefined);
});

test('confirmation access requires a scoped receipt or owning organization session', async () => {
  const handler = publicRouter.stack
    .find((layer) => {
      return layer.route?.path === '/registrations/:registrationId';
    })
    .route.stack.at(-1).handle;
  const id = 'EVT-TEST12345678';
  const original = Registration.findOne;
  let queries = 0;
  const record = {
    registrationId: id,
    fullName: 'Participant',
    email: 'private@example.com',
    ticketCategoryName: 'General',
    answers: { private: 'never return' },
    event: { slug: 'event' },
  };
  let response;
  const res = {
    set() {
      return this;
    },
    json(body) {
      response = body;

      return this;
    },
  };
  try {
    Registration.findOne = () => {
      queries++;

      return {
        populate: async () => {
          return record;
        },
      };
    };
    await assert.rejects(
      handler({ params: { registrationId: id }, cookies: {} }, res, (error) => {
        throw error;
      }),
      (error) => {
        return error.status === 403;
      },
    );
    assert.equal(queries, 0);
    assert.equal(verifyReceipt(signReceipt(id), 'EVT-OTHER1234567'), false);
    await handler(
      {
        params: { registrationId: id },
        cookies: { [receiptCookie(id)]: signReceipt(id) },
      },
      res,
      (error) => {
        throw error;
      },
    );
    assert.equal(response.data.email, 'private@example.com');
    assert.equal(response.data.answers, undefined);
  } finally {
    Registration.findOne = original;
  }
});

test('registration reservation rechecks closure and time window atomically', async () => {
  const oldFind = Event.findOne;
  const oldUpdate = Event.findOneAndUpdate;
  const oldOrg = Organization.exists;
  let predicate;
  let update;
  const event = new Event({
    org,
    name: 'Event',
    slug: 'event',
    status: 'published',
    ticketCategories: [{ name: 'General', quantity: 2 }],
    formFields: [{ key: 'email', label: 'Email', type: 'email', required: true }],
  });
  const handler = publicRouter.stack
    .find((layer) => {
      return layer.route?.path === '/events/:slug/register';
    })
    .route.stack.at(-1).handle;
  try {
    Event.findOne = async () => {
      return event;
    };
    Organization.exists = async () => {
      return true;
    };
    Event.findOneAndUpdate = async (filter, mutation) => {
      predicate = filter;
      update = mutation;

      return null;
    };
    await assert.rejects(
      handler(
        {
          params: { slug: 'event' },
          body: {
            ticketCategoryId: event.ticketCategories[0].id,
            answers: { email: 'test@example.com' },
          },
        },
        {},
        (error) => {
          throw error;
        },
      ),
      (error) => {
        return error.status === 409;
      },
    );
    assert.deepEqual(predicate.registrationsClosed, { $ne: true });
    assert.equal(predicate.$and.length, 2);
    assert.equal(update.$inc.__v, 1);
  } finally {
    Event.findOne = oldFind;
    Event.findOneAndUpdate = oldUpdate;
    Organization.exists = oldOrg;
  }
});

test('image uploads validate bytes, byte limits and decoding rather than only names', async () => {
  await assert.rejects(
    processAndUpload({
      size: 10,
      mimetype: 'image/png',
      buffer: Buffer.from('not an image'),
    }),
    (error) => {
      return error.status === 415;
    },
  );
  await assert.rejects(
    processAndUpload({
      size: 6 * 1024 * 1024,
      mimetype: 'image/png',
      buffer: Buffer.alloc(0),
    }),
    (error) => {
      return error.status === 413;
    },
  );
  await assert.rejects(
    processAndUpload({
      size: 15,
      mimetype: 'image/svg+xml',
      buffer: Buffer.from('<svg/>'),
    }),
    (error) => {
      return error.status === 415;
    },
  );
  const buffer = await sharp({
    create: { width: 4, height: 4, channels: 3, background: '#31536f' },
  })
    .png()
    .toBuffer();
  assert.ok(buffer.length > 0);
});

test('unexpected error responses never expose stack traces, database URIs or driver details', () => {
  let response;
  const res = {
    status(value) {
      this.statusCode = value;

      return this;
    },
    json(value) {
      response = value;
    },
  };
  const old = console.error;
  console.error = () => {};
  try {
    errorHandler(
      new Error('mongodb://private-host secret token'),
      { requestId: 'test' },
      res,
      () => {},
    );
  } finally {
    console.error = old;
  }
  assert.equal(res.statusCode, 500);
  assert.ok(!JSON.stringify(response).includes('private-host'));
  assert.equal(response.error.code, 'INTERNAL_ERROR');
});

test('stale event editor saves fail instead of overwriting a concurrent registration count', async () => {
  const original = Event.collection.updateOne;
  const event = Event.hydrate({
    _id: org,
    org,
    name: 'Event',
    slug: 'event',
    __v: 4,
    ticketCategories: [{ _id: other, name: 'General', quantity: 100, registered: 5 }],
  });
  event.ticketCategories[0].quantity = 120;
  let predicate;
  try {
    Event.collection.updateOne = async (filter) => {
      predicate = filter;

      return { matchedCount: 0, modifiedCount: 0 };
    };
    await assert.rejects(event.save(), (error) => {
      return error.name === 'VersionError';
    });
    assert.equal(predicate.__v, 4);
  } finally {
    Event.collection.updateOne = original;
  }
});

test('CSV export quotes cells and neutralizes formulas after whitespace/control prefixes', async () => {
  const { csvCell } = await import('../src/security/csv.js');
  for (const value of ['=HYPERLINK("x")', ' +SUM(A1:A2)', '\t@evil', '\r\n-CMD']) {
    assert.ok(csvCell(value).startsWith('"\''));
  }
  assert.equal(csvCell('one,"two"'), '"one,""two"""');
  assert.equal(csvCell(['Design', 'Engineering']), '"Design; Engineering"');
});

test('valid PNG and AVIF bytes are re-encoded as WebP without contacting cloud services', async () => {
  const { default: cloudinary } = await import('../src/config/cloudinary.js');
  const old = cloudinary.config();
  try {
    cloudinary.config({ cloud_name: '' });
    for (const format of ['png', 'avif']) {
      const buffer = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#31536f' },
      })
        [format]()
        .toBuffer();
      const asset = await processAndUpload(
        { size: buffer.length, mimetype: `image/${format}`, buffer },
        { kind: 'banner', orgId: org },
      );
      assert.equal(asset.format, 'webp');
      assert.ok(asset.publicId.startsWith(`local/${org}/`));
      assert.ok(asset.url.startsWith('data:image/webp;base64,'));
    }
  } finally {
    cloudinary.config(old);
  }
});

test('an organizer cannot republish a platform-taken-down event', async () => {
  const { default: router } = await import('../src/modules/events/events.routes.js');
  const handler = router.stack
    .find((layer) => {
      return layer.route?.path === '/:eventId/status';
    })
    .route.stack.at(-1).handle;
  const original = Event.findOne;
  const event = new Event({
    org,
    name: 'Event',
    status: 'unpublished',
    takedownReason: 'Platform review',
  });
  try {
    Event.findOne = async (filter) => {
      assert.equal(filter.org, org);

      return event;
    };
    await assert.rejects(
      handler(
        { params: { eventId: event.id }, user: { id: org }, body: { action: 'publish' } },
        {},
        (error) => {
          throw error;
        },
      ),
      (error) => {
        return error.status === 403 && error.code === 'PLATFORM_TAKEDOWN';
      },
    );
  } finally {
    Event.findOne = original;
  }
});

test('asset cleanup refuses foreign namespace IDs even if older stored content contains one', async () => {
  const { default: cloudinary } = await import('../src/config/cloudinary.js');
  const { removeAsset } = await import('../src/modules/uploads/image.service.js');
  const original = cloudinary.uploader.destroy;
  const deleted = [];
  try {
    cloudinary.uploader.destroy = async (id) => {
      deleted.push(id);

      return { result: 'ok' };
    };
    await removeAsset(`events-platform/${other}/hero/image`, org);
    assert.equal(deleted.length, 0);
    await removeAsset(`events-platform/${org}/hero/image`, org);
    assert.equal(deleted.length, 1);
  } finally {
    cloudinary.uploader.destroy = original;
  }
});

test('logout clears the browser session and revokes previously issued organization sessions', async () => {
  const { default: router } = await import('../src/modules/auth/auth.routes.js');
  const handler = router.stack
    .find((layer) => {
      return layer.route?.path === '/logout';
    })
    .route.stack.at(-1).handle;
  const user = new Organization({
    _id: org,
    name: 'Org',
    email: 'org@example.com',
    phone: '+14155550123',
    passwordHash: 'test-only',
  });
  const oldFind = Organization.findById;
  const oldUpdate = Organization.updateOne;
  let mutation;
  let cleared;
  try {
    Organization.findById = async () => {
      return user;
    };
    Organization.updateOne = async (_filter, update) => {
      mutation = update;

      return { matchedCount: 1 };
    };
    const res = {
      clearCookie(name) {
        cleared = name;

        return this;
      },
      json() {
        return this;
      },
    };
    await handler({ cookies: { gatherly_token: signSession(user) } }, res, (error) => {
      throw error;
    });
    assert.equal(mutation.$inc.sessionVersion, 1);
    assert.equal(cleared, 'gatherly_token');
  } finally {
    Organization.findById = oldFind;
    Organization.updateOne = oldUpdate;
  }
});
