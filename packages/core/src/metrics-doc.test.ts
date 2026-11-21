import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * docs/METRICS.md cites the test that mirrors each worked example as
 * [`describe › it`]. This keeps the citations honest: every cited title must
 * exist in a core test file, so a renamed or deleted test fails the build.
 */
const docPath = fileURLToPath(new URL('../../../docs/METRICS.md', import.meta.url));
const srcDir = fileURLToPath(new URL('.', import.meta.url));

const doc = readFileSync(docPath, 'utf8');
const tests = readdirSync(srcDir)
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => readFileSync(`${srcDir}/${f}`, 'utf8'))
  .join('\n');

/** `[`a › b`, `c › d`]` → ["a › b", "c › d"] */
const citations = [...doc.matchAll(/\[(`[^\]]+`)\]/g)].flatMap((m) =>
  [...m[1]!.matchAll(/`([^`]+)`/g)].map((x) => x[1]!),
);

describe('METRICS.md citations', () => {
  it('cites at least one test per section', () => {
    expect(citations.length).toBeGreaterThanOrEqual(20);
  });

  it.each(citations)('%s exists', (citation) => {
    // Each segment is a describe/it title; "*" means "every test in that block".
    for (const segment of citation.split(' › ').filter((s) => s !== '*')) {
      expect(tests, `missing test title: ${segment}`).toContain(`'${segment}'`);
    }
  });
});
