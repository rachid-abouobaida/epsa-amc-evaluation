/**
 * Production launcher for the standalone build (`pnpm run start`).
 *
 * `next.config.mjs` sets `output: 'standalone'`, and `next start` refuses to
 * serve that output — it only warns and exits. The standalone bundle ships its
 * own server, which expects `.next/static` and `public` to sit next to it; the
 * `postbuild` step (`scripts/prepare-standalone.mjs`) copies both in.
 *
 * Defaults `PORT` to the same port the dev server uses, so `pnpm run start`
 * mirrors `pnpm run dev` locally. Any explicit `PORT`/`HOSTNAME` wins, which is
 * what the container image and the Playwright `webServer` rely on.
 */
import { access } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const server = path.join(process.cwd(), '.next', 'standalone', 'server.js');

try {
  await access(server);
} catch {
  console.error(
    '[start] no standalone build found — run `pnpm run build` first.\n' +
      `[start] expected ${path.relative(process.cwd(), server)}`,
  );
  process.exit(1);
}

process.env.PORT ??= '6767';
process.env.HOSTNAME ??= '0.0.0.0';

await import(pathToFileURL(server).href);
