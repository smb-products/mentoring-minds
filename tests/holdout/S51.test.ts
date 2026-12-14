/**
 * S51 holdouts: the cross-spawn that actually loads under @vercel/blob is past the advisory's range
 * (7.0.0–7.1.0), and it still runs a command with its arguments intact. Follows the same lookup Node does,
 * so it passes once upstream drops or replaces a link in the chain.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** The folder Node would load `name` from, for code living in `from`. */
function find(name: string, from: string): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    const at = join(dir, 'node_modules', name);
    if (existsSync(join(at, 'package.json'))) return realpathSync(at);
    if (dir === dirname(dir)) return null;
  }
}

/** cross-spawn as @vercel/blob's own chain sees it, or null if the chain no longer uses it. */
function crossSpawnUnderBlob() {
  let dir = find('@vercel/blob', root);
  expect(dir, '@vercel/blob is installed').not.toBeNull();
  for (const name of ['@vercel/oidc', '@vercel/cli-exec', 'execa', 'cross-spawn']) {
    dir = find(name, dir!);
    if (!dir) return null;
  }
  return dir;
}

describe('S51: cross-spawn under @vercel/blob', () => {
  it('is newer than the vulnerable 7.0.0–7.1.0', (ctx) => {
    const dir = crossSpawnUnderBlob();
    if (!dir) return ctx.skip('@vercel/blob no longer uses cross-spawn');
    const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string };
    const [major, minor, patch] = version.split('.').map(Number);
    const patched = major > 7 || (major === 7 && (minor > 1 || (minor === 1 && patch > 0)));
    expect(patched, `cross-spawn ${version}`).toBe(true);
  });

  it('still runs a command and passes shell characters through as plain text', (ctx) => {
    const dir = crossSpawnUnderBlob();
    if (!dir) return ctx.skip('@vercel/blob no longer uses cross-spawn');
    const spawn = createRequire(import.meta.url)(dir) as typeof import('node:child_process').spawn & {
      sync: typeof import('node:child_process').spawnSync;
    };
    const args = ['two words', 'a&b|c', '"quoted"', '$HOME', ';echo no', ''];
    const run = spawn.sync(process.execPath, ['-e', 'console.log(JSON.stringify(process.argv.slice(1)))', '--', ...args], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    expect(JSON.parse(String(run.stdout))).toEqual(args);
  });
});
