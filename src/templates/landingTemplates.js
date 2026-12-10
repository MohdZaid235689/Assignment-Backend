import { storedPhoneDigits } from '../security/inputPolicy.js';

export const LANDING_TEMPLATES = [
  {
    id: 'classic',
    name: 'Community gathering',
    description:
      'A welcoming introduction beside your banner, followed by practical visitor information.',
    sections: ['about', 'venue', 'schedule', 'speakers', 'sponsors', 'faqs', 'contact'],
    theme: {
      primaryColor: '#31536F',
      backgroundColor: '#F3F5F6',
      textColor: '#213344',
      fontFamily: 'Plus Jakarta Sans',
      borderRadius: 'md',
    },
  },
  {
    id: 'modern',
    name: 'Conference & sessions',
    description:
      'An editorial introduction above a wide banner, with the programme and guests closer to the top.',
    sections: ['about', 'schedule', 'speakers', 'sponsors', 'venue', 'faqs', 'contact'],
    theme: {
      primaryColor: '#276153',
      backgroundColor: '#F1F5F1',
      textColor: '#213B33',
      fontFamily: 'Plus Jakarta Sans',
      borderRadius: 'md',
    },
  },
];

const titles = {
  about: 'About the Event',
  schedule: 'Event Schedule',
  speakers: 'Speakers / Guests',
  sponsors: 'Sponsors',
  venue: 'Venue Details',
  faqs: 'FAQs',
  contact: 'Contact Information',
};

export function makeLandingTemplate(templateId, event = {}) {
  const template = LANDING_TEMPLATES.find((item) => {
    return item.id === templateId;
  });
  if (!template) {
    throw new Error('Choose a supported landing page template.');
  }
  const content = {
    about: { text: event.description || '' },
    schedule: {
      items: event.startTime
        ? [{ time: event.startTime, title: event.name || 'Event', description: '' }]
        : [],
    },
    speakers: { items: [] },
    sponsors: { items: [] },
    venue: {
      address: [event.venue?.name, event.venue?.address, event.venue?.city]
        .filter(Boolean)
        .join(', '),
      notes: '',
      mapUrl: event.venue?.mapUrl || '',
    },
    faqs: {
      items: [
        {
          question: 'Is registration free?',
          answer: 'Yes. All ticket categories for this event are free.',
        },
        {
          question: 'How do I reserve a place?',
          answer:
            'Choose an available ticket and complete the registration form on this page. Your confirmation includes a registration ID.',
        },
      ],
    },
    contact: {
      email: event.contact?.email || event.organizer?.email || '',
      phone: storedPhoneDigits(event.contact?.phone || event.organizer?.phone || ''),
      website: '',
    },
  };

  return {
    template: template.id,
    theme: { ...template.theme },
    hero: {
      heading: event.name || 'Your event',
      subheading: event.description || '',
      ctaLabel: 'Reserve your place',
    },
    highlights: [],
    sections: template.sections.map((type, order) => {
      return {
        id: `template-${template.id}-${type}`,
        type,
        title: titles[type],
        order,
        enabled:
          !['speakers', 'sponsors'].includes(type) &&
          (type !== 'schedule' || Boolean(event.startTime)),
        content: content[type],
      };
    }),
  };
}
