import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmationSender } from '../src/emails/sender.js';
import { confirmationMessage } from '../src/emails/confirmationTemplate.js';

test('unverified and placeholder sender addresses cannot silently fall back to personal SMTP identity', () => {
  assert.equal(
    confirmationSender({
      MAIL_FROM: 'Gatherly <hello@example.com>',
      MAIL_FROM_VERIFIED: true,
    }).ready,
    false,
  );
  assert.equal(
    confirmationSender({
      MAIL_FROM: 'Gatherly <registrations@brand.test>',
      MAIL_FROM_VERIFIED: false,
    }).ready,
    false,
  );
  assert.equal(
    confirmationSender({
      MAIL_FROM: 'Gatherly <bad\r\nBcc: other@brand.test>',
      MAIL_FROM_VERIFIED: true,
    }).ready,
    false,
  );
  const verified = confirmationSender({
    MAIL_FROM: 'Old name <registrations@brand.test>',
    MAIL_FROM_VERIFIED: true,
  });
  assert.equal(verified.ready, true);
  assert.deepEqual(verified.from, {
    name: 'Gatherly',
    address: 'registrations@brand.test',
  });
});

test('confirmation email uses branded layout, escaped content, plain-text alternative and no personal addresses in its body', () => {
  const registration = {
    registrationId: 'EVT-TEST12345678',
    email: 'private@example.com',
    fullName: 'Private Person',
    ticketCategoryName: 'General',
  };
  const event = {
    name: 'Digital Marketing Bootcamp <2026>',
    slug: 'digital-marketing-2026',
    date: new Date('2026-12-20T12:00:00Z'),
    startTime: '14:00',
    endTime: '17:00',
    venue: {
      name: 'Business Innovation Center, Sector 18',
      address: 'Atta Market Road, Sector 18',
      city: 'Noida',
    },
  };
  const message = confirmationMessage(registration, event, 'https://platform.test');
  assert.ok(message.html.includes('Gatherly'));
  assert.ok(!message.html.includes(registration.email));
  assert.ok(!message.text.includes(registration.email));
  assert.ok(!message.html.includes('<2026>'));
  assert.ok(message.html.includes('&lt;2026&gt;'));
  assert.ok(message.text.includes('14:00 – 17:00 IST'));
  assert.ok(message.text.includes('20 December 2026'));
  assert.ok(
    message.text.includes(
      'Business Innovation Center, Sector 18, Atta Market Road, Noida',
    ),
  );
  assert.ok(
    message.html.includes('/event/digital-marketing-2026/confirmation/EVT-TEST12345678'),
  );
  assert.ok(message.text.includes('browser you used to register'));
});
