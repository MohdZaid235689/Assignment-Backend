import mongoose from 'mongoose';

const image = new mongoose.Schema(
  {
    url: String,
    publicId: String,
    width: Number,
    height: Number,
    format: { type: String, default: 'webp' },
    bytes: Number,
    blurDataURL: String,
  },
  { _id: false },
);
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    phone: { type: String, required: true },
    passwordHash: { type: String, required: true, select: false },
    sessionVersion: { type: Number, default: 0 },
    description: { type: String, default: '', maxlength: 1000 },
    logo: image,
    role: { type: String, enum: ['org', 'admin'], default: 'org' },
    isActive: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.sessionVersion;

        return ret;
      },
    },
  },
);
export default mongoose.model('Organization', schema);
