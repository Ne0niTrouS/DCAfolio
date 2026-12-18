import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { login, logout, type Ask } from './login';
import { sessionPath } from './session-store';
import { sessionlessClient } from './supabase';

/** The public project values from the repository's .env, if it has them. */
function envDefaults(): { url?: string; anonKey?: string } {
  try {
    const text = readFileSync(join(process.cwd(), '.env'), 'utf8');
    const value = (name: string) =>
      new RegExp(`^${name}=(.*)$`, 'm')
        .exec(text)?.[1]
        ?.trim()
        .replace(/^['"]|['"]$/g, '') || undefined;
    return { url: value('VITE_SUPABASE_URL'), anonKey: value('VITE_SUPABASE_ANON_KEY') };
  } catch {
    return {};
  }
}

/** Reads one line; a secret one is not echoed to the terminal. */
const ask: Ask = (question, options) =>
  new Promise((resolve) => {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    if (options?.secret) {
      const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput;
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => {
        if (s.startsWith(question)) write.call(rl, s);
      };
    }
    rl.question(question, (answer) => {
      if (options?.secret) process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
  });

const path = sessionPath(process.env, homedir());
const log = (line: string) => console.error(line);
const command = process.argv[2];

try {
  if (command === 'login') {
    await login({ ask, createClient: sessionlessClient, path, defaults: envDefaults(), log });
  } else if (command === 'logout') {
    await logout({ path, createClient: sessionlessClient, log });
  } else {
    log('Usage: npm run mcp:login | npm run mcp:logout');
    process.exitCode = 2;
  }
} catch (error) {
  log(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
