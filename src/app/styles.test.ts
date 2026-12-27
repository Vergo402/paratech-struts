import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vite's root is src/app, so Tailwind scans only that folder by default. Without
// this line a class used only in src/ui gets no rule and the screen loses its
// margins with no error (critique rank 11).
describe('Tailwind sources', () => {
  it('scans src/ui as well as src/app', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/app/styles.css'), 'utf8');
    expect(css).toMatch(/^@source "\.\.\/ui";$/m);
  });
});
