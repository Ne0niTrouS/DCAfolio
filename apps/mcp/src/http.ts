import type { DataClient } from '@dcafolio/data';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';

import { createServer } from './server';

/** Public values only: the project URL, its anon key and this endpoint's own URL. */
export type RemoteConfig = {
  supabaseUrl: string;
  supabaseAnonKey: string;
  resourceUrl: string;
};

/** A client that sends the caller's token on every request, so RLS sees the owner. */
export type BearerClientFactory = (config: RemoteConfig, token: string) => DataClient;

export function remoteConfigFrom(env: Record<string, string | undefined>): RemoteConfig {
  const need = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`Missing environment variable ${name} for the MCP endpoint.`);
    return value;
  };
  return {
    supabaseUrl: need('SUPABASE_URL').replace(/\/+$/, ''),
    supabaseAnonKey: need('SUPABASE_ANON_KEY'),
    resourceUrl: need('MCP_RESOURCE_URL'),
  };
}

/** RFC 9728: tells a client which authorization server issues tokens for this endpoint. */
export function protectedResourceMetadata(config: RemoteConfig) {
  return {
    resource: config.resourceUrl,
    authorization_servers: [`${config.supabaseUrl}/auth/v1`],
    bearer_methods_supported: ['header'],
    resource_name: 'DCAfolio',
  };
}

function metadataUrl(config: RemoteConfig): string {
  return `${new URL(config.resourceUrl).origin}/.well-known/oauth-protected-resource`;
}

function unauthorized(config: RemoteConfig, error?: string): Response {
  const challenge = [
    `resource_metadata="${metadataUrl(config)}"`,
    ...(error ? [`error="${error}"`] : []),
  ].join(', ');
  return new Response(JSON.stringify({ error: error ?? 'unauthorized' }), {
    status: 401,
    headers: { 'content-type': 'application/json', 'www-authenticate': `Bearer ${challenge}` },
  });
}

function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '');
  return match?.[1]?.trim() || null;
}

/**
 * One MCP request, start to finish.
 *
 * Stateless: a new server and transport per request, so nothing is shared
 * between callers and no session store is needed on a serverless host. The
 * token is checked by Supabase itself before any tool runs; the same token
 * then carries every query, so Row Level Security decides what is read.
 */
export async function handleMcpRequest(
  request: Request,
  deps: { config: RemoteConfig; clientFor: BearerClientFactory; now: () => Date },
): Promise<Response> {
  const token = bearerToken(request);
  if (!token) return unauthorized(deps.config);

  const client = deps.clientFor(deps.config, token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return unauthorized(deps.config, 'invalid_token');

  const server = createServer({ getClient: async () => client, now: deps.now });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
