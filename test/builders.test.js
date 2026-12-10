import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANDING_TEMPLATES,
  makeLandingTemplate,
} from '../src/templates/landingTemplates.js';

process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/builder-tests';
process.env.JWT_SECRET ||= 'builder-tests-only-not-a-production-key';
const { default: Event } = await import('../src/models/Event.js');
const { default: Organization } = await import('../src/models/Organization.js');
const { default: eventsRouter } = await import('../src/modules/events/events.routes.js');
const { default: publicRouter } =
  await import('../src/modules/publicEvents/public.routes.js');
const { validateAnswers } = await import('../src/security/answers.js');
const { landingSchema, formSchema } = await import('../src/security/schemas.js');
const org = '507f1f77bcf86cd799439011';
const handler = (router, path, method) => {
  return router.stack
    .find((layer) => {
      return layer.route?.path === path && layer.route.methods[method];
    })
    .route.stack.at(-1).handle;
};
const next = (error) => {
  throw error;
};

test('both API starter templates validate with complete section definitions', () => {
  const event = {
    name: 'Community Connect',
    description: 'An afternoon to connect.',
    startTime: '10:00',
    venue: { name: 'Community Hall', city: 'Noida' },
    contact: { email: 'events@example.com' },
  };
  for (const template of LANDING_TEMPLATES) {
    const draft = makeLandingTemplate(template.id, event);
    assert.equal(draft.sections.length, 7);
    assert.equal(landingSchema.safeParse(draft).success, true);
    assert.equal(
      draft.sections.find((section) => {
        return section.type === 'contact';
      }).content.email,
      'events@example.com',
    );
    assert.equal(
      draft.sections.find((section) => {
        return section.type === 'speakers';
      }).enabled,
      false,
    );
  }
});

test('new event drafts receive a populated editable template from the create endpoint', async () => {
  const previous = [Event.exists, Event.create];
  let created;
  try {
    Event.exists = async () => {
      return false;
    };
    Event.create = async (body) => {
      created = body;

      return new Event(body);
    };
    await handler(eventsRouter, '/', 'post')(
      {
        user: {
          id: org,
          name: 'Organization',
          email: 'events@example.com',
          phone: '9876543210',
        },
        body: {
          name: 'New event',
          description: 'An event introduction',
          startTime: '10:00',
        },
      },
      {
        status(code) {
          assert.equal(code, 201);

          return this;
        },
        json() {},
      },
      next,
    );
    assert.equal(created.landingPage.sections.length, 7);
    assert.equal(created.landingPage.template, 'classic');
    assert.equal(
      created.landingPage.sections.find((section) => {
        return section.type === 'contact';
      }).content.email,
      'events@example.com',
    );
    assert.equal(landingSchema.safeParse(created.landingPage).success, true);
  } finally {
    [Event.exists, Event.create] = previous;
  }
});

test('landing builder saves all seven sections and the public response reflects layout, content, order and theme', async () => {
  const event = new Event({
    org,
    name: 'Builder event',
    slug: 'builder-event',
    status: 'published',
    ticketCategories: [{ name: 'General', quantity: 10 }],
  });
  let saves = 0;
  event.save = async () => {
    saves++;
  };
  const previous = [Event.findOne, Organization.exists];
  const sections = [
    { type: 'about', content: { text: 'Our event story' } },
    {
      type: 'schedule',
      content: {
        items: [{ time: '10:00', title: 'Welcome', description: 'Meet the organizers' }],
      },
    },
    {
      type: 'speakers',
      content: {
        items: [{ name: 'Alex Rivera', role: 'Host', bio: 'Community organizer' }],
      },
    },
    {
      type: 'sponsors',
      content: { items: [{ name: 'Local partner', url: 'https://example.com' }] },
    },
    {
      type: 'venue',
      content: {
        address: 'Community Hall, Noida',
        notes: 'Use the north entrance',
        mapUrl: 'https://maps.google.com/',
      },
    },
    {
      type: 'faqs',
      content: { items: [{ question: 'Is admission free?', answer: 'Yes.' }] },
    },
    {
      type: 'contact',
      content: {
        email: 'events@example.com',
        phone: '9876543210',
        website: 'https://example.com/events',
      },
    },
  ].map((section, order) => {
    return { ...section, id: section.type, title: section.type, enabled: true, order };
  });
  const body = {
    template: 'modern',
    theme: {
      primaryColor: '#276153',
      backgroundColor: '#F1F5F1',
      textColor: '#213B33',
      fontFamily: 'Arial',
      borderRadius: 'none',
    },
    hero: {
      heading: 'Come together',
      subheading: 'A community gathering',
      ctaLabel: 'Join us',
    },
    highlights: ['Free admission', 'Meet your neighbors'],
    sections,
  };
  try {
    Event.findOne = async (filter) => {
      assert.ok(filter.org === org || filter.slug === 'builder-event');

      return event;
    };
    Organization.exists = async () => {
      return true;
    };
    const req = { params: { eventId: event.id }, user: { id: org }, body };
    let response;
    await handler(eventsRouter, '/:eventId/landing-page', 'put')(
      req,
      {
        json: (result) => {
          response = result;
        },
      },
      next,
    );
    assert.equal(saves, 1);
    assert.equal(response.data.template, 'modern');
    assert.equal(response.data.sections.length, 7);
    await handler(eventsRouter, '/:eventId/landing-page/sections/reorder', 'patch')(
      {
        ...req,
        body: {
          orderedIds: sections
            .map((s) => {
              return s.id;
            })
            .reverse(),
        },
      },
      { json() {} },
      next,
    );
    assert.equal(event.landingPage.sections[0].id, 'contact');
    await handler(publicRouter, '/events/:slug', 'get')(
      { params: { slug: 'builder-event' } },
      {
        set() {
          return this;
        },
        json: (result) => {
          response = result;
        },
      },
      next,
    );
    assert.equal(response.data.landingPage.sections[0].type, 'contact');
    assert.equal(response.data.landingPage.theme.fontFamily, 'Arial');
    assert.equal(response.data.landingPage.hero.heading, 'Come together');
    // Single-content sections start empty; they must not accidentally contain an items array.
    for (const type of ['venue', 'contact', 'about']) {
      assert.ok(
        landingSchema.safeParse({
          ...body,
          sections: [
            { id: type, type, title: type, enabled: true, order: 0, content: {} },
          ],
        }).success,
      );
    }
  } finally {
    [Event.findOne, Organization.exists] = previous;
  }
});

test('form builder configuration survives model serialization and drives all nine public answer types', async () => {
  const fields = [
    { key: 'email', label: 'Email', type: 'email', required: true },
    {
      key: 'full-name',
      label: 'Full name',
      type: 'text',
      required: true,
      placeholder: 'Your full name',
      validation: { minLength: 2, maxLength: 100 },
    },
    {
      key: 'address',
      label: 'Address',
      type: 'textarea',
      validation: { maxLength: 1000 },
    },
    { key: 'phone', label: 'Phone', type: 'phone' },
    { key: 'age', label: 'Age', type: 'number', validation: { min: 18, max: 65 } },
    { key: 'year', label: 'Year', type: 'dropdown', options: ['Year 1', 'Year 2'] },
    {
      key: 'attendance',
      label: 'Attending as',
      type: 'radio',
      options: ['Student, full-time', 'Professional'],
    },
    {
      key: 'interests',
      label: 'Interests',
      type: 'checkbox',
      options: ['Design', 'Engineering'],
      required: true,
    },
    { key: 'birthday', label: 'Birthday', type: 'date' },
  ].map((field, order) => {
    return { ...field, order };
  });
  const event = new Event({ org, name: 'Event', slug: 'event' });
  const previous = Event.findOne;
  event.save = async () => {};
  try {
    Event.findOne = async (filter) => {
      assert.equal(filter.org, org);

      return event;
    };
    let response;
    await handler(eventsRouter, '/:eventId/form', 'put')(
      { params: { eventId: event.id }, user: { id: org }, body: { formFields: fields } },
      {
        json: (result) => {
          response = result;
        },
      },
      next,
    );
    assert.equal(response.data.length, 9);
    assert.equal(event.formFields[1].placeholder, 'Your full name');
    assert.equal(event.formFields[4].validation.max, 65);
    const answers = {
      email: 'USER@EXAMPLE.COM',
      'full-name': 'José García',
      address: 'Noida',
      phone: '9876543210',
      age: '21',
      year: 'Year 2',
      attendance: 'Student, full-time',
      interests: ['Engineering'],
      birthday: '2000-02-29',
    };
    const clean = validateAnswers(event.formFields, answers);
    assert.equal(clean.email, 'user@example.com');
    assert.equal(clean.age, 21);
    for (const patch of [
      { age: '17' },
      { age: '66' },
      { email: 'invalid' },
      { phone: 'bad' },
      { interests: [] },
      { year: 'Year 3' },
    ]) {
      assert.throws(
        () => {
          return validateAnswers(event.formFields, { ...answers, ...patch });
        },
        (error) => {
          return error.status === 400;
        },
      );
    }
    assert.equal(
      formSchema.safeParse({
        formFields: fields.filter((field) => {
          return field.type !== 'email';
        }),
      }).success,
      false,
    );
    const removedDefaults = fields.filter((field) => {
      return !['full-name', 'phone'].includes(field.key);
    });
    assert.equal(formSchema.safeParse({ formFields: removedDefaults }).success, true);
    assert.equal(
      formSchema.safeParse({
        formFields: [...fields, { key: 'duplicate', label: 'Year', type: 'text' }],
      }).success,
      false,
    );
  } finally {
    Event.findOne = previous;
  }
});
