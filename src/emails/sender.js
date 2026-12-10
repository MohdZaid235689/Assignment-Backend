import { z } from 'zod';

export function confirmationSender(config) {
  const value = String(config.MAIL_FROM || '').trim();
  const match = value.match(/^(?:[^<>\r\n]+<([^<>\r\n]+)>|([^<>\s\r\n]+))$/);
  const address = (match?.[1] || match?.[2] || '').trim();
  if (
    !z.email().safeParse(address).success ||
    /@(?:example\.(?:com|org|net)|localhost)$/i.test(address)
  ) {
    return {
      ready: false,
      reason:
        'Configure a real verified MAIL_FROM address before sending confirmation emails.',
    };
  }
  if (!config.MAIL_FROM_VERIFIED) {
    return {
      ready: false,
      reason:
        'Verify the sender address with your mail provider, then set MAIL_FROM_VERIFIED=true. Gmail can otherwise replace it with the personal SMTP login address.',
    };
  }

  return { ready: true, from: { name: 'Gatherly', address } };
}
