export function plainTextError(value) {
  if (typeof value !== 'string') {
    return '';
  }
  if (
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u.test(
      value,
    )
  ) {
    return 'Remove hidden control characters from this field.';
  }
  const normalized = value
    .replace(/&(?:lt|#0*60|#x0*3c);/gi, '<')
    .replace(/&(?:gt|#0*62|#x0*3e);/gi, '>');
  if (
    /<\s*(?:\/?\s*[a-z][^>]*>|\/?\s*(?:script|iframe|object|embed|svg|img)\b|!--)/i.test(
      normalized,
    )
  ) {
    return 'Use plain text without HTML or script tags.';
  }

  return '';
}

export function credentialError(value) {
  return /[\u0000-\u001F\u007F]/u.test(value)
    ? 'Passwords cannot contain hidden control characters.'
    : '';
}

export function phoneDigits(value) {
  const raw = String(value ?? '');
  const digits = raw.replace(/[^0-9]/g, '');
  const local =
    digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;

  return local.slice(0, 10);
}

export function storedPhoneDigits(value) {
  if (value == null) {
    return value;
  }
  const digits = String(value).replace(/[^0-9]/g, '');

  return digits.length === 10 || (digits.length === 12 && digits.startsWith('91'))
    ? phoneDigits(value)
    : value;
}
