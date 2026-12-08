/** The public address of TourFlow. */
export const CANONICAL_SITE = 'https://thetourflow.com';

/**
 * Base URL for links in e-mails, invites and redirects, without a trailing slash.
 * NEXT_PUBLIC_SITE_URL wins (localhost in development), except the old
 * *.vercel.app address, which is replaced by the real domain.
 */
export function siteUrl(): string {
  const env = (process.env.NEXT_PUBLIC_SITE_URL ?? '').trim().replace(/\/$/, '');
  if (!env || env.includes('.vercel.app')) {
    return process.env.VERCEL_ENV === 'production' || env ? CANONICAL_SITE : '';
  }
  return env;
}
