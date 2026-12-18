import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import {
  deleteSession,
  readSession,
  sessionPath,
  writeSession,
  type StoredSession,
} from '../session-store';

const STORED: StoredSession = {
  supabaseUrl: 'https://project.supabase.co',
  supabaseAnonKey: 'anon-key',
  session: { access_token: 'access-1', refresh_token: 'refresh-1', expires_at: 1_900_000_000 },
};

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dcafolio-mcp-'));
  file = join(dir, 'nested', 'session.json');
});

describe('sessionPath', () => {
  it('falls back to ~/.config/dcafolio/session.json', () => {
    expect(sessionPath({}, '/home/a')).toBe('/home/a/.config/dcafolio/session.json');
  });

  it('honours XDG_CONFIG_HOME', () => {
    expect(sessionPath({ XDG_CONFIG_HOME: '/cfg' }, '/home/a')).toBe(
      '/cfg/dcafolio/session.json',
    );
  });

  it('lets DCAFOLIO_MCP_SESSION name the file outright', () => {
    expect(
      sessionPath({ DCAFOLIO_MCP_SESSION: '/tmp/s.json', XDG_CONFIG_HOME: '/cfg' }, '/home/a'),
    ).toBe('/tmp/s.json');
  });
});

describe('writeSession and readSession', () => {
  it('round-trips the stored session', async () => {
    await writeSession(file, STORED);

    expect(await readSession(file)).toEqual(STORED);
  });

  it('writes the file with mode 0600 and no password field', async () => {
    await writeSession(file, STORED);

    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readFile(file, 'utf8')).not.toMatch(/password/i);
  });

  it('reads null when there is no file', async () => {
    expect(await readSession(file)).toBeNull();
  });

  it('reads null from a corrupt file', async () => {
    await writeSession(file, STORED);
    await writeFile(file, '{not json');

    expect(await readSession(file)).toBeNull();
  });

  it('reads null from JSON of the wrong shape', async () => {
    await writeSession(file, STORED);
    await writeFile(file, JSON.stringify({ supabaseUrl: 'x' }));

    expect(await readSession(file)).toBeNull();
  });
});

describe('deleteSession', () => {
  it('removes the file', async () => {
    await writeSession(file, STORED);
    await deleteSession(file);

    expect(await readSession(file)).toBeNull();
  });

  it('succeeds when there is nothing to delete', async () => {
    await expect(deleteSession(file)).resolves.toBeUndefined();
  });
});
