export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function validEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export const MAX_ACCOUNT_VERSION = 2147483647;

export function validDisplayName(name: string): boolean {
  return Boolean(name) && [...name].length <= 100 && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name);
}

export function validNewPassword(password: string): boolean {
  return password.length <= 256 && [...password].length >= 15 && !/[\r\n\p{Cs}]/u.test(password);
}

export function validExistingPassword(password: unknown): password is string {
  return typeof password === 'string' && password.length > 0 && password.length <= 256;
}

export const displayNameMessage = 'Enter a single-line display name of 1–100 characters without control characters.';
export const newPasswordMessage = 'Enter a password of 15–256 characters within the sign-in length limit, without line breaks.';
