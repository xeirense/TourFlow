import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Frame-Options',        value: 'DENY' },                       // no embedding (clickjacking)
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy',        value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy',     value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  // PDF documents: react-pdf runs on the server and reads the bundled fonts
  serverExternalPackages: ['@react-pdf/renderer'],
  outputFileTracingIncludes: {
    '/api/documents/**': ['./assets/fonts/**'],
    '/d/**':             ['./assets/fonts/**'],
  },
  images: {
    // Hotel images pasted as URLs can come from any https host
    remotePatterns: [{ protocol: 'https', hostname: '**' }],
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
