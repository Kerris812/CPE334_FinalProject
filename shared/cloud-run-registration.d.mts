export interface RegistrationAssertion { v: 1; ip: string; ts: number; nonce: string }
export const ASSERTION_HEADER: string;
export const TOKEN_HEADER: string;
export const PATH_HEADER: string;
export const ASSERTION_MAX_AGE: number;
export function normalizeIp(value: unknown): string | undefined;
export function managedIngressIp(value: unknown): string | undefined;
export function runOrigin(value: unknown): string | undefined;
export function registrationTarget(value: unknown): boolean;
export function parseAssertion(value: unknown, nowSeconds?: number): RegistrationAssertion | undefined;
export function assertionAudience(origin: string, method: string, target: string, body: Uint8Array, assertion: RegistrationAssertion): string;
