import nodemailer from 'nodemailer';
import { env } from './env.js';

export const mailer = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      disableFileAccess: true,
      disableUrlAccess: true,
      requireTLS: env.NODE_ENV === 'production',
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;
