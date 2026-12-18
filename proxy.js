import { NextResponse } from 'next/server';

// Allow WebAssembly for the compressed house model. Each HTML response
// authorises its own Next.js scripts. Textures and models stay on this site.
export function proxy(request) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const development = process.env.NODE_ENV === 'development';
  const policy = [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' 'nonce-" +
      nonce +
      "' 'strict-dynamic' 'wasm-unsafe-eval'" +
      (development ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "connect-src 'self' blob: data:" + (development ? ' ws: wss:' : ''),
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

// Only document routes require a fresh nonce. Avoid a proxy invocation for
// each panorama, material, manifest, icon or API request.
export const config = {
  matcher: ['/', '/:page([a-zA-Z0-9-]+)'],
};
