import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    org: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    registrationId: { type: String, required: true, unique: true },
    ticketCategoryId: { type: mongoose.Schema.Types.ObjectId, required: true },
    ticketCategoryName: String,
    answers: { type: mongoose.Schema.Types.Mixed, default: {} },
    fullName: String,
    email: { type: String, lowercase: true, trim: true, required: true },
    phone: String,
    status: { type: String, enum: ['confirmed', 'cancelled'], default: 'confirmed' },
    emailSent: { type: Boolean, default: false },
  },
  { timestamps: true },
);
schema.index({ event: 1, email: 1 }, { unique: true });
schema.index({ event: 1, createdAt: -1 });
schema.index({ fullName: 'text', email: 'text', phone: 'text' });
export default mongoose.model('Registration', schema);
