// Vercel Function: the remote MCP endpoint for Claude connectors (Claude Duet,
// claude.ai). All logic lives in apps/mcp; `npm run build` bundles it first.
import { handleMcp } from '../apps/mcp/dist/vercel.js';

export const GET = handleMcp;
export const POST = handleMcp;
export const DELETE = handleMcp;
