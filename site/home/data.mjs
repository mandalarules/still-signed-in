import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const countedStatuses = new Set(['PASS', 'FAIL', 'INCOMPLETE']);
export const escapeHtml = value => String(value).replace(/[&<>"']/g, char => entities[char]);

export function loadData() {
  const { cases, clients } = JSON.parse(read('../../results/scoreboard.json'));
  const checks = JSON.parse(read('./checks.json'));
  const caseIds = cases.map(({ id }) => id);
  const checkIds = new Set(checks.map(check => check.case));
  assert.ok(checkIds.size === checks.length, 'checks.json lists a duplicate case ID.');
  for (const check of checks) {
    assert.ok(caseIds.includes(check.case), `Case ${check.case} in checks.json is missing from scoreboard.json.`);
    assert.ok(typeof check.text === 'string' && check.text.trim(), `Case ${check.case} needs check text.`);
  }

  const scores = ['Claude Code', 'Codex'].map(name => {
    assert.ok(Object.hasOwn(clients, name), `${name} is missing from the scoreboard.`);
    const results = clients[name];
    const countedIds = caseIds.filter(id => countedStatuses.has(results[id]?.status));
    const total = countedIds.length;
    assert.ok(total === checks.length,
      `${name} has ${total} counted cases in scoreboard.json, but checks.json lists ${checks.length} checks.`);
    assert.ok(total > 0, `${name} has no counted cases in scoreboard.json.`);
    for (const id of countedIds) {
      assert.ok(checkIds.has(id), `${name} has a counted result for case ${id}, which is missing from checks.json.`);
    }
    return {
      name,
      passed: countedIds.filter(id => results[id].status === 'PASS').length,
      total,
    };
  });
  return { checks, scores };
}
