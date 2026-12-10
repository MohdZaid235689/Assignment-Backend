import { plainTextError } from './inputPolicy.js';
import { ApiError } from '../utils/ApiError.js';
import { email, phone, calendarDate } from './schemas.js';

// Keep the personal-name rule aligned with the client fieldValidation helper.
export function isPersonalNameField(field) {
  const normalize = (value) => {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ');
  };

  return (
    ['text', 'textarea'].includes(field.type) &&
    [field.key, field.label].some((value) => {
      return /^(?:(?:full|first|last|given|family|middle|your|participant|attendee) )?name$|^fullname$/.test(
        normalize(value),
      );
    })
  );
}
export function validPersonalName(value) {
  return (
    typeof value === 'string' &&
    value.trim().length >= 2 &&
    value.trim().length <= 100 &&
    /^[\p{L}\p{M}][\p{L}\p{M} .\u0027\u2019\u00B7-]*$/u.test(value.trim())
  );
}

export function validateAnswers(fields, answers) {
  const known = new Set(
    fields.map((f) => {
      return f.key;
    }),
  );
  if (
    Object.keys(answers).some((key) => {
      return !known.has(key);
    })
  ) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'The form has changed. Refresh the event page before registering.',
    );
  }
  const clean = Object.create(null);
  for (const field of fields) {
    const fail = (message) => {
      throw new ApiError(400, 'VALIDATION_ERROR', message, { [field.key]: message });
    };
    let value = answers[field.key];
    if (typeof value === 'string') {
      const problem = plainTextError(value);
      if (problem) {
        fail(problem);
      }
      value = value.trim();
    }
    if (value == null || value === '' || (Array.isArray(value) && value.length === 0)) {
      if (field.required) {
        fail(`${field.label} is required.`);
      }
      continue;
    }
    if (field.type === 'checkbox') {
      if (
        !Array.isArray(value) ||
        value.some((v) => {
          return (
            typeof v !== 'string' || plainTextError(v) || !field.options?.includes(v)
          );
        }) ||
        new Set(value).size !== value.length
      ) {
        fail(`Choose valid options for ${field.label}.`);
      }
    } else if (field.type === 'number') {
      if (
        typeof value !== 'number' &&
        (typeof value !== 'string' || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(value))
      ) {
        fail(`Enter a valid number for ${field.label}.`);
      }
      value = Number(value);
      if (
        !Number.isFinite(value) ||
        Math.abs(value) > 1e12 ||
        (field.validation?.min != null && value < field.validation.min) ||
        (field.validation?.max != null && value > field.validation.max)
      ) {
        fail(`Enter a valid number for ${field.label}.`);
      }
    } else {
      if (typeof value !== 'string') {
        fail(`${field.label} must be text.`);
      }
      const textError = plainTextError(value);
      if (textError) {
        fail(textError);
      }
      if (isPersonalNameField(field) && !validPersonalName(value)) {
        fail(
          'Enter a valid name (2–100 characters) using letters, spaces, apostrophes, periods or hyphens.',
        );
      }
      const max =
        field.type === 'phone'
          ? 10
          : (field.validation?.maxLength ?? (field.type === 'textarea' ? 2000 : 500));
      if (
        value.length > max ||
        (field.type !== 'phone' &&
          field.validation?.minLength != null &&
          value.length < field.validation.minLength)
      ) {
        fail(
          `${field.label} must be ${field.validation?.minLength || 1}–${max} characters.`,
        );
      }
      if (field.type === 'email') {
        const parsed = email.safeParse(value);
        if (!parsed.success) {
          fail('Please enter a valid email address.');
        }
        value = parsed.data;
      }
      if (field.type === 'phone' && !phone.safeParse(value).success) {
        fail('Enter a valid Indian mobile number: 10 digits starting with 6, 7, 8 or 9.');
      }
      if (field.type === 'date' && !calendarDate.safeParse(value).success) {
        fail('Please select a valid date.');
      }
      if (['dropdown', 'radio'].includes(field.type) && !field.options?.includes(value)) {
        fail(`Choose one of the listed options for ${field.label}.`);
      }
    }
    clean[field.key] = value;
  }

  return clean;
}
