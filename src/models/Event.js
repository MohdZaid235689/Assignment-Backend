import mongoose from 'mongoose';

const image = new mongoose.Schema(
  {
    url: String,
    publicId: String,
    width: Number,
    height: Number,
    format: String,
    bytes: Number,
    blurDataURL: String,
  },
  { _id: false },
);
const section = new mongoose.Schema(
  {
    id: String,
    type: String,
    enabled: { type: Boolean, default: true },
    order: Number,
    title: String,
    content: mongoose.Schema.Types.Mixed,
  },
  { _id: false },
);
const ticket = new mongoose.Schema({
  name: { type: String, required: true },
  description: String,
  quantity: { type: Number, min: 0, required: true },
  registered: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
});
const field = new mongoose.Schema({
  key: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String, default: 'text' },
  required: { type: Boolean, default: false },
  placeholder: String,
  options: [String],
  validation: {
    minLength: Number,
    maxLength: Number,
    min: Number,
    max: Number,
    pattern: String,
  },
  order: Number,
  isDefault: { type: Boolean, default: false },
});
const schema = new mongoose.Schema(
  {
    org: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    name: { type: String, required: true },
    slug: { type: String, unique: true, index: true },
    description: String,
    category: { type: String, default: 'Other' },
    date: Date,
    startTime: String,
    endTime: String,
    mode: { type: String, enum: ['online', 'offline', 'hybrid'], default: 'offline' },
    venue: { name: String, address: String, city: String, mapUrl: String },
    onlineLink: String,
    organizer: { name: String, email: String, phone: String },
    contact: { email: String, phone: String },
    banner: image,
    logo: image,
    gallery: [image],
    videoUrl: String,
    status: {
      type: String,
      enum: ['draft', 'published', 'unpublished', 'cancelled'],
      default: 'draft',
    },
    registrationsClosed: { type: Boolean, default: false },
    registrationStart: Date,
    registrationEnd: Date,
    maxRegistrations: { type: Number, default: null },
    totalRegistered: { type: Number, default: 0 },
    ticketCategories: [ticket],
    formFields: [field],
    landingPage: {
      template: { type: String, default: 'classic' },
      theme: {
        primaryColor: String,
        backgroundColor: String,
        textColor: String,
        fontFamily: String,
        borderRadius: String,
      },
      hero: { heading: String, subheading: String, ctaLabel: String, bannerImage: image },
      highlights: [String],
      sections: [section],
    },
    takedownReason: String,
  },
  { timestamps: true, optimisticConcurrency: true },
);
schema.index({ org: 1, createdAt: -1 });
schema.index({ status: 1, date: 1 });
export default mongoose.model('Event', schema);
