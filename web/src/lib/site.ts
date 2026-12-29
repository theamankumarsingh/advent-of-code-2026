export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const SITE = 'https://theamankumarsingh.github.io';
export const REPO_URL = 'https://github.com/theamankumarsingh/advent-of-code-2026';

/** Build a site-absolute URL that respects Astro's base path. */
export function href(path = ''): string {
  const clean = path.replace(/^\/+/, '');
  return `${BASE}/${clean}`;
}

export function dayHref(day: number): string {
  return href(`days/${day}/`);
}

export function repoFileHref(filePath: string): string {
  const encoded = filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${REPO_URL}/blob/main/${encoded}`;
}

export function inlineCode(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return escaped.replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export interface VerificationLike {
  status: string;
  output: string | null;
  elapsedMs: number | null;
  exitCode: number | null;
  command: string;
  verifiedAt?: string;
  verifiedAtCommit?: string;
  slow?: boolean;
  note?: string;
  error?: string;
  pythonVersion?: string;
}

export interface ScriptLike {
  part: number;
  path: string;
  filename: string;
  githubUrl: string;
  lines: number;
  bytes: number;
  code: string;
  verification: VerificationLike;
}

export interface DayLike {
  day: number;
  title: string;
  p1: boolean;
  p2: boolean;
  complete: boolean;
  status: 'open' | 'cracked' | 'sealed';
  statusLabel: string;
  stars: number;
  folderExists: boolean;
  folderUrl: string;
  input: {
    exists: boolean;
    path: string | null;
    bytes?: number;
    lines?: number;
    charset?: { size: number; description: string; symbols: string[] | null };
    dimensions?: string;
    shape?: string;
    metrics: { label: string; value: string }[];
    note?: string;
  };
  scripts: ScriptLike[];
}
