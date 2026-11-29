import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseMiddlewareClient } from '@/lib/supabase-middleware';

// The one address customers and agencies should use. Every Vercel deployment
// also gets its own *.vercel.app URL; those old builds keep old code forever,
// so production traffic on any of them is sent to the canonical host.
const CANONICAL_HOST = process.env.CANONICAL_HOST || 'tour-flow-nine.vercel.app';
const AUTH_PATHS = ['/dashboard', '/create', '/login', '/register', '/forgot-password', '/reset-password'];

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
  if (!AUTH_PATHS.some(p => pathname === p || pathname.startsWith(p + '/'))) {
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
