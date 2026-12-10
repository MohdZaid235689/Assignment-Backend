import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import '../src/models/Event.js';
import Registration from '../src/models/Registration.js';
import { registrationIdSchema } from '../src/security/schemas.js';
import { confirmationSender } from '../src/emails/sender.js';
import { confirmationMessage } from '../src/emails/confirmationTemplate.js';
import { sendRegistrationConfirmation } from '../src/emails/registrationConfirmation.js';

const [registrationId, mode] = process.argv.slice(2);
let acceptedByProvider = false;
try {
  if (
    !registrationIdSchema.safeParse(registrationId).success ||
    !['--preview', '--send'].includes(mode)
  ) {
    throw new Error(
      'Usage: node scripts/resend-confirmation.js EVT-REGISTRATION-ID --preview|--send',
    );
  }
  if (mode === '--send') {
    const sender = confirmationSender(env);
    if (!sender.ready) {
      throw new Error(sender.reason);
    }
    if (!env.SMTP_HOST) {
      throw new Error('Configure SMTP before sending confirmation emails.');
    }
  }
  await connectDatabase();
  const registration = await Registration.findOne({
    registrationId,
    status: 'confirmed',
  }).populate('event');
  if (!registration?.event) {
    throw new Error('No confirmed registration with this reference and event was found.');
  }
  if (mode === '--preview') {
    const folder = fileURLToPath(new URL('../docs/email-previews/', import.meta.url));
    await fs.mkdir(folder, { recursive: true });
    const file = path.join(folder, `${registrationId}.html`);
    await fs.writeFile(
      file,
      confirmationMessage(registration, registration.event, env.CLIENT_URL).html,
    );
    console.info(JSON.stringify({ status: 'preview_created', file }));
  } else {
    const accepted = await sendRegistrationConfirmation(registration, registration.event);
    if (!accepted) {
      throw new Error(
        'The provider did not accept the confirmation email. It was not marked as sent.',
      );
    }
    acceptedByProvider = true;
    await Registration.updateOne(
      { _id: registration._id },
      { $set: { emailSent: true } },
    );
    console.info(JSON.stringify({ status: 'accepted_by_mail_provider', registrationId }));
  }
} catch (error) {
  console.error(
    JSON.stringify({
      status: acceptedByProvider ? 'accepted_but_tracking_failed' : 'not_sent',
      message: acceptedByProvider
        ? 'Mail was accepted by the provider, but its database delivery flag could not be updated.'
        : error.message,
    }),
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
