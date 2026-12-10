import { argon2id, hash } from 'argon2';

export const hashPassword = (password: string | Buffer) => hash(password, { type: argon2id });
