import { handleMcpRequest, protectedResourceMetadata, remoteConfigFrom } from './http';
import { bearerClient } from './supabase';

/**
 * What the Vercel Functions in `/api` call. Bundled to `dist/vercel.js` by the
 * build, because the workspace packages ship TypeScript source that Node
 * cannot load as it is.
 */

function misconfigured(error: unknown): Response {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  return new Response(message, { status: 500, headers: { 'content-type': 'text/plain' } });
}

export async function handleMcp(request: Request): Promise<Response> {
  let config;
  try {
    config = remoteConfigFrom(process.env);
  } catch (error) {
    return misconfigured(error);
  }
  return handleMcpRequest(request, { config, clientFor: bearerClient, now: () => new Date() });
}

export async function handleMetadata(): Promise<Response> {
  try {
    return Response.json(protectedResourceMetadata(remoteConfigFrom(process.env)));
  } catch (error) {
    return misconfigured(error);
  }
}
