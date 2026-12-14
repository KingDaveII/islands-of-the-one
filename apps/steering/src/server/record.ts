/**
 * The record of a chat, David's answer on the ticket: its shape, and the check before it may be
 * shown or posted. The repo is public, so a record never carries the staging domain, the app's
 * host name, an address, a private key or anything shaped like a token (CLAUDE.md → Public repo).
 * The check names each such part by where it is, never by quoting it into a log.
 */
import { RECORD_HEADINGS, type Problem } from '../shared/chat.js';

export const RECORD_TEMPLATE = `### What David decided

- …

### What David did

- Nothing.

### Still open

- Nothing.
`;

export interface Record_ {
  decided: string;
  did: string;
  stillOpen: string;
}

/** A comment that is a record: it has the "What David decided" heading. Else null. */
export function parseRecord(text: string): Record_ | null {
  const sections = new Map<string, string>();
  let current: string | null = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const m = /^#{2,4}\s+(.+?)\s*$/.exec(line);
    const name = m?.[1] === undefined ? undefined : RECORD_HEADINGS.find((h) => h === m[1]);
    if (name !== undefined) {
      current = name;
      sections.set(name, '');
    } else if (m !== null) current = null;
    else if (current !== null) sections.set(current, `${sections.get(current) ?? ''}${line}\n`);
  }
  const decided = sections.get(RECORD_HEADINGS[0]);
  if (decided === undefined) return null;
  return {
    decided: decided.trim(),
    did: (sections.get(RECORD_HEADINGS[1]) ?? '').trim(),
    stillOpen: (sections.get(RECORD_HEADINGS[2]) ?? '').trim(),
  };
}

/** Whether a record leaves something open: its "Still open" is anything but "Nothing.". */
export function leavesOpen(text: string): boolean {
  const record = parseRecord(text);
  if (record === null) return false;
  const rest = record.stillOpen
    .split('\n')
    .map((l) => l.replace(/^\s*[-*+]\s*/, '').trim())
    .filter((l) => l !== '');
  return rest.some((l) => !/^(nothing|none|n\/a|…|\.\.\.)[.!]?$/i.test(l));
}

const TOKEN_SHAPES: readonly RegExp[] = [
  /\bgh[pousr]_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{16,}/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\btrig_[A-Za-z0-9]{8,}/g,
];
/** Any long run of letters and digits; a commit hash (hex, 40 at most) is not one. */
const LONG_RUN = /[A-Za-z0-9]{32,}/g;
const PRIVATE_KEY =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g;
const IPV4 = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.]*\d)/g;
/** IPv6: eight groups, or a `::` form with a digit in it (so `a::b` in prose is not one). */
const IPV6 =
  /(?<![0-9A-Fa-f:])(?:(?:[0-9A-Fa-f]{1,4}:){7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{0,4}::(?:[0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{0,4})(?![0-9A-Fa-f:])/g;
const SSLIP = /\b[A-Za-z0-9.-]+\.(?:sslip|nip)\.io\b/gi;

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface PublicRules {
  /** The host names the app answers to (STEERING_ALLOWED_HOSTS): `steer.<the staging domain>`. */
  hosts: readonly string[];
}

/**
 * The parts of a text that may not go to the public repo, in the order they appear, without
 * overlaps (the first found wins).
 */
export function publicProblems(text: string, rules: PublicRules): Problem[] {
  const found: Problem[] = [];
  const add = (re: RegExp, what: string, keep: (m: string) => boolean = () => true): void => {
    for (const m of text.matchAll(re)) {
      if (m[0] !== '' && keep(m[0]))
        found.push({ what, start: m.index, end: m.index + m[0].length });
    }
  };
  add(PRIVATE_KEY, 'a private key');
  for (const re of TOKEN_SHAPES) add(re, 'something shaped like a token');
  for (const host of rules.hosts) {
    const name = host.trim().toLowerCase();
    if (name === '' || !name.includes('.')) continue;
    add(
      new RegExp(`(?<![A-Za-z0-9-])${escape(name)}(?![A-Za-z0-9-])`, 'gi'),
      'the app’s host name',
    );
    // `steer.<domain>`: the rest is the staging domain, on its own or under any other name.
    const domain = name.split('.').slice(1).join('.');
    if (domain.includes('.')) {
      add(
        new RegExp(`(?<![A-Za-z0-9-])(?:[A-Za-z0-9-]+\\.)*${escape(domain)}(?![A-Za-z0-9-])`, 'gi'),
        'the staging domain',
      );
    }
  }
  add(SSLIP, 'a server address');
  add(IPV4, 'an IP address', (m) => m.split('.').every((n) => Number(n) <= 255));
  add(IPV6, 'an IP address', (m) => (m.includes('::') ? /\d/.test(m) && m.length >= 3 : true));
  add(LONG_RUN, 'something shaped like a token', (m) => {
    if (/^[0-9a-f]{1,40}$/.test(m)) return false;
    return /[A-Za-z]/.test(m) && /\d/.test(m);
  });
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Problem[] = [];
  for (const p of found) {
    const last = out[out.length - 1];
    if (last === undefined || p.start >= last.end) out.push(p);
  }
  return out;
}

/** One line for an error: what to remove, by kind, never the text itself. */
export function problemsLine(problems: readonly Problem[]): string {
  const kinds = [...new Set(problems.map((p) => p.what))];
  return `The repo is public. Remove ${kinds.join(', ')} before this is posted.`;
}
