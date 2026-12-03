import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { SocialError } from './notices';
import { LIMITS } from './types';

const RESERVED_HANDLES = new Set(['admin', 'help', 'mira', 'moderator', 'society', 'soe', 'support']);
const HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function newSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function tokenMatches(token: string, hash: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(token) || !/^[a-f0-9]{64}$/.test(hash)) return false;
  const actual = Buffer.from(hashSessionToken(token), 'hex');
  const expected = Buffer.from(hash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function stripControls(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

export function requireDisplayName(value: string): string {
  const name = stripControls(value).replace(/\s+/g, ' ').trim();
  if (!name || name.length > LIMITS.displayName) throw new SocialError('invalid-name');
  return name;
}

export function requireHandle(value: string): string {
  const handle = stripControls(value).trim().toLowerCase();
  if (!HANDLE.test(handle) || handle.length < LIMITS.handleMin || handle.length > LIMITS.handleMax) {
    throw new SocialError('invalid-handle');
  }
  if (RESERVED_HANDLES.has(handle)) throw new SocialError('reserved-handle');
  return handle;
}

export function optionalBio(value: string): string {
  const bio = cleanBody(value);
  if (bio.length > LIMITS.bio) throw new SocialError('invalid-bio');
  return bio;
}

export function requireBody(value: string): string {
  const body = cleanBody(value);
  if (!body || body.length > LIMITS.body) throw new SocialError('invalid-body');
  return body;
}

export function cleanBody(value: string): string {
  return stripControls(value)
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function excerpt(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  if (flat.length <= 180) return flat;
  return `${flat.slice(0, 177)}...`;
}

export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(date);
}
