/**
 * Complete Next's standalone output for `pnpm run start`.
 *
 * `output: 'standalone'` emits a server bundle but deliberately *not* the
 * static assets: you are expected to copy them yourself (Docker does it in the
 * `runner` stage). Without this step the standalone server boots and serves
 * HTML, but every `/_next/static/**` request 404s — no CSS, no client JS.
 *
 * Runs from `postbuild`, so `pnpm run build` produces a runnable standalone
 * server and the CI e2e job (which starts that server) has assets to serve.
 * A no-op when there is no standalone output — Vercel builds its own.
 */
import { access, cp } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const standalone = path.join(root, '.next', 'standalone');

const exists = (target) =>
  access(target).then(
    () => true,
    () => false,
  );

if (!(await exists(standalone))) {
  console.log('[prepare-standalone] no standalone output — nothing to do');
  process.exit(0);
}

const copies = [
  [
    path.join(root, '.next', 'static'),
    path.join(standalone, '.next', 'static'),
  ],
  [path.join(root, 'public'), path.join(standalone, 'public')],
];

for (const [from, to] of copies) {
  if (!(await exists(from))) {
    console.log(
      `[prepare-standalone] skipped (missing): ${path.relative(root, from)}`,
    );
    continue;
  }
  await cp(from, to, { recursive: true });
  console.log(`[prepare-standalone] copied ${path.relative(root, from)}`);
}
