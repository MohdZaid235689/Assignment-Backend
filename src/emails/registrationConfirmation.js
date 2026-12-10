import { mailer } from '../config/mailer.js';
import { env } from '../config/env.js';
import { confirmationSender } from './sender.js';
import { confirmationMessage } from './confirmationTemplate.js';

export async function sendRegistrationConfirmation(registration, event) {
  if (!mailer) {
    return false;
  }
  const sender = confirmationSender(env);
  if (!sender.ready) {
    console.warn(
      JSON.stringify({ event: 'confirmation_sender_unverified', message: sender.reason }),
    );

    return false;
  }
  const result = await mailer.sendMail({
    from: sender.from,
    to: registration.email,
    ...confirmationMessage(registration, event, env.CLIENT_URL),
  });

  return Boolean(result.accepted?.length);
}
