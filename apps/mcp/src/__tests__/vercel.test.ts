import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { handleMcp, handleMetadata } from '../vercel';

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key');
  vi.stubEnv('MCP_RESOURCE_URL', 'https://dcafolio.vercel.app/api/mcp');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the Vercel entry points', () => {
  it('challenges a request without a token', async () => {
    const response = await handleMcp(
      new Request('https://dcafolio.vercel.app/api/mcp', { method: 'POST', body: '{}' }),
    );

    expect(response.status).toBe(401);
  });

  it('serves the protected-resource metadata as JSON from the environment', async () => {
    const response = await handleMetadata();

    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toMatchObject({
      resource: 'https://dcafolio.vercel.app/api/mcp',
      authorization_servers: ['https://x.supabase.co/auth/v1'],
    });
  });

  it('answers 500 naming the missing setting rather than crashing', async () => {
    vi.stubEnv('SUPABASE_ANON_KEY', '');

    const response = await handleMetadata();

    expect(response.status).toBe(500);
    expect(await response.text()).toMatch(/SUPABASE_ANON_KEY/);
  });
});
