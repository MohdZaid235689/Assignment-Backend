import '../src/config/env.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDatabase } from '../src/config/db.js';
import Organization from '../src/models/Organization.js';
import Event from '../src/models/Event.js';
import Registration from '../src/models/Registration.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo seeding is disabled in production.');
}
await connectDatabase();
const org = await Organization.findOneAndUpdate(
  { email: 'demo@org.com' },
  {
    $set: {
      name: 'Gatherly Demo',
      phone: '9876543210',
      passwordHash: await bcrypt.hash('Demo@12345', 12),
      description: 'A sample event host.',
    },
  },
  { upsert: true, new: true, setDefaultsOnInsert: true },
);
if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  await Organization.findOneAndUpdate(
    { email: process.env.ADMIN_EMAIL.toLowerCase() },
    {
      $set: {
        name: 'Platform Admin',
        phone: '9876543211',
        passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12),
        role: 'admin',
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
}
let event = await Event.findOne({ slug: 'gatherly-community-night' });
if (!event) {
  event = await Event.create({
    org: org._id,
    name: 'Gatherly Community Night',
    slug: 'gatherly-community-night',
    description: 'An evening of ideas, good company and creative energy.',
    category: 'Community',
    date: new Date(Date.now() + 30 * 86400000),
    startTime: '18:00',
    endTime: '21:00',
    mode: 'offline',
    venue: { name: 'The Foundry', address: '45 Main Street', city: 'Brooklyn' },
    status: 'published',
    ticketCategories: [
      { name: 'General Admission', quantity: 150 },
      { name: 'Student', quantity: 50 },
      { name: 'Community', quantity: 30 },
    ],
    formFields: [
      { key: 'full-name', label: 'Full name', type: 'text', required: true, order: 0 },
      { key: 'email', label: 'Email', type: 'email', required: true, order: 1 },
      { key: 'phone', label: 'Phone', type: 'phone', required: true, order: 2 },
      { key: 'college', label: 'College / University', type: 'text', order: 3 },
      { key: 'course', label: 'Course / Branch', type: 'text', order: 4 },
      {
        key: 'year',
        label: 'Year of study',
        type: 'dropdown',
        options: ['1st', '2nd', '3rd', '4th', 'Graduate'],
        order: 5,
      },
      { key: 'company', label: 'Company', type: 'text', order: 6 },
      { key: 'age', label: 'Age', type: 'number', order: 7 },
      {
        key: 'gender',
        label: 'Gender',
        type: 'dropdown',
        options: ['Woman', 'Man', 'Non-binary', 'Prefer not to say'],
        order: 8,
      },
    ],
    landingPage: {
      template: 'classic',
      theme: {
        primaryColor: '#4F46E5',
        backgroundColor: '#FFFFFF',
        textColor: '#0F172A',
        fontFamily: 'Plus Jakarta Sans',
        borderRadius: 'xl',
      },
      hero: {
        heading: 'Ideas worth sharing.',
        subheading: 'An evening for curious people and generous ideas.',
        ctaLabel: 'Save your seat',
      },
      highlights: [
        'Meet your local creative community',
        'Hear stories from people building things',
        'Leave with a new idea',
      ],
      sections: [
        {
          id: 'about',
          type: 'about',
          enabled: true,
          order: 0,
          title: 'A night for good ideas',
          content: {
            text: 'Come as you are. Leave with a few new connections and something to think about.',
          },
        },
        {
          id: 'schedule',
          type: 'schedule',
          enabled: true,
          order: 1,
          title: 'The evening',
          content: {
            items: [
              {
                time: '18:00',
                title: 'Doors open',
                description: 'Meet, mingle and grab a drink.',
              },
              {
                time: '19:00',
                title: 'Stories and ideas',
                description: 'Short talks from local makers.',
              },
            ],
          },
        },
        {
          id: 'speakers',
          type: 'speakers',
          enabled: true,
          order: 2,
          title: 'People you’ll hear from',
          content: { items: [] },
        },
        {
          id: 'sponsors',
          type: 'sponsors',
          enabled: true,
          order: 3,
          title: 'With thanks',
          content: { items: [] },
        },
        {
          id: 'venue',
          type: 'venue',
          enabled: true,
          order: 4,
          title: 'Find us',
          content: {
            address: '45 Main Street, Brooklyn',
            mapUrl: '',
            notes: 'Doors open at 6 PM.',
          },
        },
        {
          id: 'faqs',
          type: 'faqs',
          enabled: true,
          order: 5,
          title: 'Good to know',
          content: {
            items: [
              { question: 'Is the event free?', answer: 'Yes, all tickets are free.' },
            ],
          },
        },
        {
          id: 'contact',
          type: 'contact',
          enabled: true,
          order: 6,
          title: 'Questions?',
          content: { email: org.email, phone: org.phone },
        },
      ],
    },
  });
}
const regData = Array.from({ length: 25 }, (_, i) => {
  return {
    event: event._id,
    org: org._id,
    registrationId: `EVT-DEMO${String(i + 1).padStart(4, '0')}`,
    ticketCategoryId: event.ticketCategories[i % 3]._id,
    ticketCategoryName: event.ticketCategories[i % 3].name,
    answers: {
      'full-name': `Guest ${i + 1}`,
      email: `guest${i + 1}@example.com`,
      phone: '9876543210',
      college: 'Gatherly University',
      year: '2nd',
    },
    fullName: `Guest ${i + 1}`,
    email: `guest${i + 1}@example.com`,
    phone: '9876543210',
    status: 'confirmed',
  };
});
await Registration.insertMany(regData, { ordered: false }).catch(() => {});
await Event.updateOne(
  { _id: event._id },
  {
    $set: {
      totalRegistered: 25,
      'ticketCategories.0.registered': 9,
      'ticketCategories.1.registered': 8,
      'ticketCategories.2.registered': 8,
    },
  },
);
await mongoose.disconnect();
console.info('Seeded demo@org.com / Demo@12345 and sample event.');
