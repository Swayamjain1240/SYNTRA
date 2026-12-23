// Locates the SYNTRA repository root. The marker is the committed .env.example.

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MARKER = '.env.example';
const PACKAGE_DIR = fileURLToPath(new URL('.', import.meta.url));

export function findProjectRoot(startDir = PACKAGE_DIR) {
  let dir = resolve(startDir);

  for (;;) {
    if (existsSync(join(dir, MARKER))) return dir;
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`Project root not found: no ${MARKER} above ${resolve(startDir)}`);
    }
    dir = parent;
  }
}
