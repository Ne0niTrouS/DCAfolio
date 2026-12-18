import { defineConfig } from 'rolldown';

/**
 * One self-contained file per entry, so Claude Desktop runs it with plain
 * `node` and needs nothing installed beside it. Only Node's built-ins stay
 * external.
 */
export default defineConfig({
  input: { server: 'src/main.ts', cli: 'src/cli.ts', vercel: 'src/vercel.ts' },
  platform: 'node',
  external: [/^node:/],
  output: {
    dir: 'dist',
    format: 'esm',
    entryFileNames: '[name].js',
    banner: '#!/usr/bin/env node',
  },
});
