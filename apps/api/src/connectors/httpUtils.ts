import { BlockedSourceError } from './types.js';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const BLOCKED_SIGNATURES = [
  'captcha',
  'cf-turnstile',
  'verify you are human',
  'access denied',
  'please enable javascript and cookies',
];

export async function fetchSafeText(url: string, timeoutMs = 15000): Promise<string> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (res.status === 401 || res.status === 403 || res.status === 429) {
    throw new BlockedSourceError(
      `Source returned HTTP ${res.status}. Use official portal link for manual import.`,
    );
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }

  const text = await res.text();
  const lower = text.slice(0, 4000).toLowerCase();
  if (BLOCKED_SIGNATURES.some((sig) => lower.includes(sig))) {
    throw new BlockedSourceError(
      'Source presented an anti-bot or CAPTCHA gate. Manual import required.',
    );
  }

  return text;
}

export async function fetchSafeJson<T>(url: string, timeoutMs = 15000): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (res.status === 401 || res.status === 403 || res.status === 429) {
    throw new BlockedSourceError(`API returned HTTP ${res.status}.`);
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }

  return (await res.json()) as T;
}
