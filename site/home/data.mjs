import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = value => String(value).replace(/[&<>"']/g, char => entities[char]);

export function loadData() {
  const { cases, clients } = JSON.parse(read('../../results/scoreboard.json'));
  const checks = JSON.parse(read('./checks.json'));
  assert.deepEqual(checks.map(check => check.case), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'L'],
    'checks.json must list cases A through J, then L.');
  for (const check of checks) {
    assert.ok(cases.some(({ id }) => id === check.case), `Case ${check.case} is missing from the scoreboard.`);
    assert.ok(typeof check.text === 'string' && check.text.trim(), `Case ${check.case} needs check text.`);
  }

  const scores = ['Claude Code', 'Codex'].map(name => {
    assert.ok(Object.hasOwn(clients, name), `${name} is missing from the scoreboard.`);
    const results = cases.map(({ id }) => clients[name][id]);
    const total = results.filter(result => result?.runs > 0).length;
    assert.ok(total > 0, `${name} has no runs in the scoreboard.`);
    return {
      name,
      passed: results.filter(result => result?.status === 'PASS').length,
      total,
    };
  });
  return { checks, scores };
}
