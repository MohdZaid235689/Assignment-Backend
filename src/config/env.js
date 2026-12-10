import 'dotenv/config';
// Sender authorization is explicit; unverified aliases must not leak a Gmail login through rewriting.
import { z } from 'zod';

function normalizeCookieDomain(value) {
  if (typeof value !== 'string') {
    return value;
  }

  const domain = value.trim();

  // Dashboard imports may preserve the quotes used for an empty dotenv value.
  if (domain === '""' || domain === "''") {
    return '';
  }

  return domain;
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGO_URI: z.string().min(1),
  JWT_SECRET: z
    .string()
    .min(16)
    .refine((v) => {
      return (
        process.env.NODE_ENV !== 'production' ||
        (v.length >= 32 && !/replace-this|change.?me|example|secret123/i.test(v))
      );
    }, 'Production requires a random JWT secret of at least 32 characters.'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_URL: z
    .string()
    .trim()
    .refine((v) => {
      try {
        const url = new URL(v);

        return ['http:', 'https:'].includes(url.protocol);
      } catch {
        return false;
      }
    }, 'CLIENT_URL must be a valid HTTP or HTTPS URL without surrounding quotes.')
    .default('http://localhost:3000'),
  COOKIE_DOMAIN: z.preprocess(
    normalizeCookieDomain,
    z
      .string()
      .refine((value) => {
        if (value === '') {
          return true;
        }

        return /^\.?[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*$/i.test(
          value,
        );
      }, 'COOKIE_DOMAIN must be empty or a hostname without quotes, protocol or path.')
      .optional(),
  ),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default('Gatherly <hello@example.com>'),
  MAIL_FROM_VERIFIED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => {
      return value === 'true';
    }),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().optional(),
});
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;
