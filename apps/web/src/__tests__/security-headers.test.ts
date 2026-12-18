import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const cloudflare = read('../../public/_headers');
const iis = read('../../public/web.config');
const indexHtml = read('../../index.html');

type VercelConfig = {
  outputDirectory?: string;
  rewrites?: { source: string; destination: string }[];
  headers?: { source: string; headers: { key: string; value: string }[] }[];
};
const vercel = JSON.parse(read('../../../../vercel.json')) as VercelConfig;

function vercelHeader(source: string, key: string): string | undefined {
  return vercel.headers
    ?.find((rule) => rule.source === source)
    ?.headers.find((header) => header.key === key)?.value;
}

function cspFromHeaders(text: string): string | undefined {
  return /Content-Security-Policy:\s*(.+)/.exec(text)?.[1]?.trim();
}

function cspFromWebConfig(text: string): string | undefined {
  return /name="Content-Security-Policy"\s+value="([^"]+)"/.exec(text)?.[1]?.trim();
}

/**
 * The session lives in localStorage, as supabase-js keeps it, so any script
 * that ran in this origin could read it. React escapes everything rendered and
 * nothing injects HTML, but a Content-Security-Policy is the layer that still
 * holds if that ever stops being true.
 */
describe('security headers', () => {
  it('sends the same Content-Security-Policy from Cloudflare Pages and from IIS', () => {
    expect(cspFromHeaders(cloudflare)).toBeDefined();
    expect(cspFromWebConfig(iis)).toBe(cspFromHeaders(cloudflare));
  });

  it('sends the same Content-Security-Policy from Vercel', () => {
    expect(vercelHeader('/(.*)', 'Content-Security-Policy')).toBe(cspFromHeaders(cloudflare));
  });

  it.each([
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'DENY'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['Strict-Transport-Security', 'max-age=31536000'],
  ])('sends %s from Vercel, as Cloudflare Pages does', (key, value) => {
    expect(vercelHeader('/(.*)', key)).toBe(value);
    expect(cloudflare).toContain(`${key}: ${value}`);
  });

  it('caches hashed assets forever on Vercel, as on Cloudflare Pages', () => {
    expect(vercelHeader('/assets/(.*)', 'Cache-Control')).toBe(
      'public, max-age=31536000, immutable',
    );
  });

  it('routes the OAuth metadata to its function before the SPA fallback', () => {
    const rewrites = vercel.rewrites ?? [];
    const metadata = rewrites.findIndex(
      (rule) =>
        rule.source.startsWith('/.well-known/oauth-protected-resource') &&
        rule.destination === '/api/oauth-protected-resource',
    );
    const fallback = rewrites.findIndex((rule) => rule.destination === '/index.html');

    expect(metadata).toBeGreaterThanOrEqual(0);
    expect(metadata).toBeLessThan(fallback);
  });

  it('serves the Vite build and falls back to index.html on Vercel', () => {
    // Without the fallback, reloading /history or /stocks/:symbol is a 404.
    expect(vercel.outputDirectory).toBe('apps/web/dist');
    expect(vercel.rewrites).toContainEqual({ source: '/(.*)', destination: '/index.html' });
  });

  it.each([
    "default-src 'self'",
    "script-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    'connect-src',
  ])('restricts %s', (directive) => {
    expect(cspFromHeaders(cloudflare)).toContain(directive);
  });

  it('allows no inline or evaluated script', () => {
    const csp = cspFromHeaders(cloudflare) ?? '';
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('lets the app reach Supabase and nothing else off-site', () => {
    const connect = /connect-src ([^;]+)/.exec(cspFromHeaders(cloudflare) ?? '')?.[1] ?? '';
    expect(connect.split(/\s+/).sort()).toEqual(
      ["'self'", 'https://*.supabase.co', 'wss://*.supabase.co'].sort(),
    );
  });

  it.each(['X-Content-Type-Options: nosniff', 'X-Frame-Options: DENY', 'Referrer-Policy'])(
    'sends %s from Cloudflare Pages, as IIS already does',
    (header) => {
      expect(cloudflare).toContain(header);
    },
  );

  it('ships an index.html with no inline script, which the policy would block', () => {
    expect(indexHtml).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
  });
});
