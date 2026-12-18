// Vercel Function: RFC 9728 metadata naming Supabase Auth as the authorization
// server. Reached through the /.well-known rewrite in vercel.json.
import { handleMetadata } from '../apps/mcp/dist/vercel.js';

export const GET = handleMetadata;
