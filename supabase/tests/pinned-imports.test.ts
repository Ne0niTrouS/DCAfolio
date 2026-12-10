import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const functionsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'functions');
const repoRoot = join(functionsDir, '..', '..');

const entryPoints = readdirSync(functionsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
  .map((entry) => join(functionsDir, entry.name, 'index.ts'));

const installed: string = JSON.parse(
  readFileSync(join(repoRoot, 'node_modules/@supabase/supabase-js/package.json'), 'utf8'),
).version;

/**
 * An Edge Function resolves its imports when it is deployed. A range such as
 * `@2` takes whatever is newest that day, so a broken or tampered release would
 * go live with the next deploy, unreviewed and untested.
 */
describe('Edge Function imports', () => {
  it.each(entryPoints)('%s pins every remote import to an exact version', (file) => {
    const specifiers = [
      ...readFileSync(file, 'utf8').matchAll(/from '((?:npm|jsr):[^']+)'/g),
    ].map((match) => match[1]!);

    expect(specifiers.length).toBeGreaterThan(0);
    for (const specifier of specifiers) {
      expect(specifier).toMatch(/@\d+\.\d+\.\d+$/);
    }
  });

  it.each(entryPoints)(
    '%s uses the supabase-js version the typecheck checks against',
    (file) => {
      expect(readFileSync(file, 'utf8')).toContain(`'npm:@supabase/supabase-js@${installed}'`);
    },
  );
});
