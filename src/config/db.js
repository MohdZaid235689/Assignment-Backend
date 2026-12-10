import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase() {
  try {
    await mongoose.connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
    });
    console.info('MongoDB connected');
  } catch {
    throw new Error(
      'Database connection failed. Check the database service and server configuration.',
    );
  }
}
