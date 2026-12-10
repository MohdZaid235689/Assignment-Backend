import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/test';
process.env.JWT_SECRET ||= 'public-event-test-secret';

const { default: Organization } = await import('../src/models/Organization.js');
Organization.exists = async () => {
  return true;
};
const org = '507f1f77bcf86cd799439011';
const { default: Event } = await import('../src/models/Event.js');
const { default: router } = await import('../src/modules/publicEvents/public.routes.js');
const handler = router.stack.find((layer) => {
  return layer.route?.path === '/events/:slug';
}).route.stack[0].handle;

test('public event response serializes Mongoose tickets and preserves availability rules', async () => {
  const findOne = Event.findOne;
  const event = new Event({
    org,
    name: 'Public event',
    slug: 'public-event',
    status: 'published',
    ticketCategories: [{ name: 'General', quantity: 10, registered: 3 }],
  });
  const response = {
    set() {
      return this;
    },
    json(body) {
      this.body = body;
    },
  };
  try {
    Event.findOne = async () => {
      return event;
    };
    await handler({ params: { slug: event.slug } }, response, (error) => {
      throw error;
    });
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.ticketCategories[0].name, 'General');
    assert.equal(response.body.data.ticketCategories[0].remaining, 7);
    assert.ok(response.body.data.ticketCategories[0]._id);
    assert.equal(response.body.data.registrationOpen, true);
    assert.equal(response.body.data.org, undefined);

    event.ticketCategories[0].registered = 10;
    await handler({ params: { slug: event.slug } }, response, (error) => {
      throw error;
    });
    assert.equal(response.body.data.ticketCategories[0].remaining, 0);
    assert.equal(response.body.data.registrationOpen, false);
    assert.equal(response.body.data.closedReason, 'sold_out');

    for (const [result, status] of [
      [null, 404],
      [new Event({ org, status: 'draft' }), 404],
      [new Event({ org, status: 'cancelled' }), 410],
    ]) {
      Event.findOne = async () => {
        return result;
      };
      await assert.rejects(
        handler({ params: { slug: 'unavailable' } }, response, (error) => {
          throw error;
        }),
        (error) => {
          return error.status === status;
        },
      );
    }
  } finally {
    Event.findOne = findOne;
  }
});

test('required checkbox groups reject an empty answer before reserving a seat', async () => {
  const original = Event.findOne;
  const event = new Event({
    org,
    name: 'Checkbox event',
    slug: 'checkbox-event',
    status: 'published',
    ticketCategories: [{ name: 'General', quantity: 10 }],
    formFields: [
      {
        key: 'topics',
        label: 'Topics',
        type: 'checkbox',
        required: true,
        options: ['Design', 'Engineering'],
      },
    ],
  });
  const register = router.stack
    .find((layer) => {
      return layer.route?.path === '/events/:slug/register';
    })
    .route.stack.at(-1).handle;
  try {
    Event.findOne = async () => {
      return event;
    };
    await assert.rejects(
      register(
        {
          params: { slug: event.slug },
          body: {
            ticketCategoryId: String(event.ticketCategories[0]._id),
            answers: { topics: [] },
          },
        },
        {},
        (error) => {
          throw error;
        },
      ),
      (error) => {
        return error.status === 400 && error.details.topics === 'Topics is required.';
      },
    );
  } finally {
    Event.findOne = original;
  }
});
