export const newPasswordMessage = 'Enter a password of 15–256 characters within the sign-in length limit, without line breaks.';

export const passwordHelp = 'Use at least 15 characters. Spaces and Unicode are allowed. Some characters, like emoji, count twice toward the 256-character sign-in limit. Line breaks are not allowed.';

export const hasPasswordLineBreak = (value: string) => /[\r\n]/.test(value);

export function validNewPassword(value: string) {
  return value.length <= 256 && [...value].length >= 15 && !/\p{Cs}/u.test(value) && !hasPasswordLineBreak(value);
}

export function validDisplayName(name: string) {
  return Boolean(name) && [...name].length <= 100 && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name);
}

export const displayNameMessage = 'Enter a single-line display name of 1–100 characters without control characters.';
