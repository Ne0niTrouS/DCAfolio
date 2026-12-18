import { homedir } from 'node:os';

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { createServer } from './server';
import { sessionPath } from './session-store';
import { signedInClient } from './signed-in-client';
import { sessionlessClient } from './supabase';

// Stdout carries the protocol; anything else goes to stderr.
const path = sessionPath(process.env, homedir());
const server = createServer({
  getClient: () =>
    signedInClient({ path, createClient: sessionlessClient, now: () => new Date() }),
  now: () => new Date(),
});

await server.connect(new StdioServerTransport());
console.error(`dcafolio MCP server ready (session file: ${path})`);
