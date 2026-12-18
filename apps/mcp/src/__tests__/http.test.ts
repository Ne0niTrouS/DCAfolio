import type { DataClient } from '@dcafolio/data';
import { createSupabaseMock } from '@dcafolio/data/testing';
import { describe, expect, it, vi } from 'vitest';

import {
  handleMcpRequest,
  protectedResourceMetadata,
  remoteConfigFrom,
  type BearerClientFactory,
  type RemoteConfig,
} from '../http';

const CONFIG: RemoteConfig = {
  supabaseUrl: 'https://x.supabase.co',
  supabaseAnonKey: 'anon-key',
  resourceUrl: 'https://dcafolio.vercel.app/api/mcp',
};

const NOW = new Date('2026-08-20T10:00:00.000Z');

function factory(options: { tokenValid: boolean }) {
  const tokens: string[] = [];
  const clientFor: BearerClientFactory = (_config, token) => {
    tokens.push(token);
    return {
      auth: {
        getUser: vi.fn(async () =>
          options.tokenValid
            ? { data: { user: { id: 'owner' } }, error: null }
            : { data: { user: null }, error: new Error('invalid JWT') },
        ),
      },
      from: (table: string) => createSupabaseMock({ data: [] }).supabase.from(table),
    } as unknown as DataClient;
  };
  return { clientFor, tokens };
}

function rpc(body: object, token?: string): Request {
  return new Request(CONFIG.resourceUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

const INITIALIZE = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'claude', version: '0' },
  },
};
const LIST_TOOLS = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };

describe('handleMcpRequest', () => {
  it('answers 401 with the protected-resource metadata challenge when no token is sent', async () => {
    const { clientFor, tokens } = factory({ tokenValid: true });

    const response = await handleMcpRequest(rpc(INITIALIZE), {
      config: CONFIG,
      clientFor,
      now: () => NOW,
    });

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain(
      'resource_metadata="https://dcafolio.vercel.app/.well-known/oauth-protected-resource"',
    );
    expect(tokens).toEqual([]);
  });

  it('answers 401 when Supabase rejects the token', async () => {
    const { clientFor } = factory({ tokenValid: false });

    const response = await handleMcpRequest(rpc(INITIALIZE, 'forged'), {
      config: CONFIG,
      clientFor,
      now: () => NOW,
    });

    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toContain('error="invalid_token"');
  });

  it('serves the eight tools to a valid token, one stateless request at a time', async () => {
    const { clientFor, tokens } = factory({ tokenValid: true });
    const deps = { config: CONFIG, clientFor, now: () => NOW };

    const init = await handleMcpRequest(rpc(INITIALIZE, 'good-token'), deps);
    expect(init.status).toBe(200);
    const initBody = (await init.json()) as { result: { serverInfo: { name: string } } };
    expect(initBody.result.serverInfo.name).toBe('dcafolio');

    const list = await handleMcpRequest(rpc(LIST_TOOLS, 'good-token'), deps);
    const { result } = (await list.json()) as { result: { tools: { name: string }[] } };
    const tools = result.tools;

    expect(tools).toHaveLength(8);
    expect(tokens.every((token) => token === 'good-token')).toBe(true);
  });
});

describe('protectedResourceMetadata', () => {
  it('names the resource and Supabase Auth as its authorization server', () => {
    expect(protectedResourceMetadata(CONFIG)).toEqual({
      resource: 'https://dcafolio.vercel.app/api/mcp',
      authorization_servers: ['https://x.supabase.co/auth/v1'],
      bearer_methods_supported: ['header'],
      resource_name: 'DCAfolio',
    });
  });
});

describe('remoteConfigFrom', () => {
  it('reads the three server variables', () => {
    expect(
      remoteConfigFrom({
        SUPABASE_URL: 'https://x.supabase.co/',
        SUPABASE_ANON_KEY: 'anon-key',
        MCP_RESOURCE_URL: 'https://dcafolio.vercel.app/api/mcp',
      }),
    ).toEqual(CONFIG);
  });

  it('names the variable that is missing', () => {
    expect(() => remoteConfigFrom({ SUPABASE_URL: 'https://x.supabase.co' })).toThrow(
      /SUPABASE_ANON_KEY/,
    );
  });
});
