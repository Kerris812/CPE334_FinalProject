import { Prisma, type PrismaClient } from '@prisma/client';
import { ApiError } from '../http/errors.js';
import { normalizeEmail, validEmail } from './account-validation.js';
import { hashPassword } from './password.js';

const registrationFields = new Set(['displayName', 'email', 'password', 'confirmPassword']);

function registrationInput(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Check the submitted fields.', { fields: { form: 'Send a registration object.' } });
  }

  const body = input as Record<string, unknown>;
  const fields: Record<string, string> = {};
  if (Object.keys(body).some(key => !registrationFields.has(key))) {
    fields.form = 'Only display name, email, password and password confirmation are accepted.';
  }
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  if (!displayName || [...displayName].length > 100 || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(displayName)) {
    fields.displayName = 'Enter a single-line display name of 1–100 characters without control characters.';
  }
  const email = normalizeEmail(body.email);
  if (!validEmail(email) || /[\p{Cc}\p{Cs}]/u.test(email)) {
    fields.email = 'Enter a valid email address (up to 254 characters).';
  }
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length > 256 || [...password].length < 15 || /\p{Cs}/u.test(password)) {
    fields.password = 'Enter a password of 15–256 characters within the sign-in length limit.';
  }
  if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== password) {
    fields.confirmPassword = 'Enter the same password again.';
  }
  if (Object.keys(fields).length) throw new ApiError(422, 'VALIDATION_ERROR', 'Check the submitted fields.', { fields });
  return { displayName, email, password };
}

export async function registerCustomer(db: PrismaClient, input: unknown) {
  const { displayName, email, password } = registrationInput(input);
  const passwordHash = await hashPassword(password);
  try {
    return await db.user.create({
      data: { displayName, email, passwordHash, role: 'CUSTOMER', isActive: true },
      select: { id: true, displayName: true, role: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
      && Array.isArray(error.meta?.target) && error.meta.target.length === 1 && error.meta.target[0] === 'email') {
      const message = 'This email address is unavailable.';
      throw new ApiError(409, 'EMAIL_UNAVAILABLE', message, { fields: { email: message } });
    }
    throw error;
  }
}
