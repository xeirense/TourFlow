import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseMiddlewareClient } from '@/lib/supabase-middleware';

// The one address customers and agencies should use. Every Vercel deployment
// also gets its own *.vercel.app URL; those old builds keep old code forever,
// so production traffic on any of them is sent to the canonical host.
const CANONICAL_HOST = process.env.CANONICAL_HOST || 'thetourflow.com';
const AUTH_PATHS = ['/dashboard', '/create', '/login', '/register', '/forgot-password', '/reset-password'];

// Pages and APIs that need a running trial or a paid month (see v26 / lib/billing.ts)
const PAID_PAGES = ['/dashboard', '/create'];
// APIs that stay open: sign-in/out, platform admin, cron, webhooks and the
// customer side of an offer (customers never have a TourFlow session anyway)
const OPEN_APIS = [
  /^\/api\/auth\//, /^\/api\/admin\//, /^\/api\/cron\//, /^\/api\/telegram\//, /^\/api\/events$/,
  /^\/api\/offers\/[^/]+\/(response|customer-data)$/, /^\/api\/documents\//,
];
const startsWithAny = (p: string, list: string[]) => list.some(x => p === x || p.startsWith(x + '/'));

export async function middleware(request: NextRequest) {
  const host = request.headers.get('host') ?? '';
  if (
    process.env.VERCEL_ENV === 'production' &&
    !request.nextUrl.pathname.startsWith('/api/') && // cron and webhooks call the deployment directly
    host.endsWith('.vercel.app') &&
    host !== CANONICAL_HOST
  ) {
    const url = request.nextUrl.clone();
    url.host = CANONICAL_HOST;
    url.protocol = 'https';
    url.port = '';
    return NextResponse.redirect(url, 308);
  }

  const { pathname } = request.nextUrl;
  const isApi      = pathname.startsWith('/api/');
  const gatedApi   = isApi && !OPEN_APIS.some(r => r.test(pathname));
  const isBilling  = pathname === '/billing';
  if (!startsWithAny(pathname, AUTH_PATHS) && !gatedApi && !isBilling) {
    return NextResponse.next();
  }

  const response = NextResponse.next({ request });
  const supabase = createSupabaseMiddlewareClient(request, response);

  // getClaims() refreshes an expired session (rewriting the cookie) and
  // verifies the JWT signature — locally when the project uses asymmetric
  // signing keys, so most page loads skip a round trip to the Auth server.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? data.claims : null;

  // Unauthenticated → redirect to login
  if (!user && (pathname.startsWith('/dashboard') || pathname.startsWith('/create'))) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (!user && isBilling) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // No running trial and no paid month → no access (payments are confirmed by hand)
  if (user && (startsWithAny(pathname, PAID_PAGES) || gatedApi)) {
    const { data: ok, error } = await supabase.rpc('my_agency_access');
    if (error) console.error('[middleware] access check', error.message);
    if (!error && ok !== true) {
      if (gatedApi) {
        return NextResponse.json(
          { error: 'Hesabınız aktiv deyil. Davam etmək üçün ödəniş tələb olunur.', billing: true },
          { status: 402 },
        );
      }
      return NextResponse.redirect(new URL('/billing', request.url));
    }
  }

  // Already logged in → skip auth pages
  if (user && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return response;
}

export const config = {
  // Every page (for the canonical-host redirect); static files and images skipped.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt|xml)$).*)'],
};
