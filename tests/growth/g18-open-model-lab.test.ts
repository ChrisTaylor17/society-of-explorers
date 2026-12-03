// G18: Open Model Lab page. Guards the public-safety promises: practice data is labelled,
// no private test material or business detail is in the public files, no backend/DB use,
// and the 12px text minimum holds. No network.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const FILES = ['app/open-model-lab/page.tsx', 'lib/model-lab/content.ts', 'lib/model-lab/practiceData.ts'];
const all = FILES.map(read).join('\n');

describe('Open Model Lab', () => {
  test('practice data is labelled on the page and in the data file', () => {
    const page = read('app/open-model-lab/page.tsx');
    expect(page).toContain('Practice data only');
    expect((page.match(/PRACTICE DATA/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(read('lib/model-lab/practiceData.ts')).toContain('PRACTICE_DATA = true');
  });

  test('no private test material, keys or business detail in public files', () => {
    expect(all).not.toMatch(/MODEL-HARNESS|canary/i);
    expect(all).not.toMatch(/nexamp/i);
    expect(all).not.toMatch(/sk-[A-Za-z0-9]{10,}|api[_-]?key/i);
    expect(all).not.toMatch(/\$\s?\d{2},\d{3}/); // no consulting prices
    expect(all).not.toMatch(/mock-incumbent|mock-challenger|claude-opus|grok-4/i); // no real or stand-in model ids
    expect(all).not.toMatch(/"(prompt|reference|rubric)"/);
  });

  test('page has no backend or database access', () => {
    const page = read('app/open-model-lab/page.tsx');
    expect(page).not.toMatch(/supabase|fetch\(|'use client'|process\.env/);
    expect(read('lib/model-lab/content.ts')).toContain('mailto:');
  });

  test('every font size is 12px or larger', () => {
    for (const m of read('app/open-model-lab/page.tsx').matchAll(/fontSize: '(\d+)px'/g)) expect(Number(m[1])).toBeGreaterThanOrEqual(12);
  });

  test('every category in the data has a public label', async () => {
    const { CATEGORY_ROWS, FAILURE_TYPES } = await import('../../lib/model-lab/practiceData.ts');
    const { CATEGORY_LABELS, FAILURE_LABELS } = await import('../../lib/model-lab/content.ts');
    for (const r of CATEGORY_ROWS) expect(CATEGORY_LABELS[r.id]).toBeDefined();
    for (const k of Object.keys(FAILURE_TYPES)) expect(FAILURE_LABELS[k]).toBeDefined();
  });

  test('listed in the sitemap and footer, and the title has no site suffix', () => {
    expect(read('app/sitemap.ts')).toContain("'/open-model-lab'");
    expect(read('components/PublicFooter.tsx')).toContain('/open-model-lab');
    expect(read('app/open-model-lab/page.tsx')).not.toMatch(/title: '[^']*(Society of Explorers|SoE)'/);
  });
});
