import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const scores = JSON.parse(read('../../results/scoreboard.json'));
const clientNames = [...Object.keys(scores.clients), ...scores.untested.map(({ client }) => client)];

const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const decode = text => text.replace(/&(?:amp|lt|gt|quot|#39);/g, entity => entities[entity]);

try {
  const html = read('./index.html');
  assert.ok(html.includes(`<time datetime="${scores.generated}">${scores.generated}</time>`),
    'The generated timestamp differs from scoreboard.json.');

  const tables = [...html.matchAll(/<table aria-labelledby="title-([^"]+)">([\s\S]*?)<\/table>/g)];
  assert.deepEqual(tables.map(([, id]) => decode(id)), scores.cases.map(({ id }) => id),
    'The HTML case IDs or their order differ from scoreboard.json.');

  let checked = 0;
  for (const [, encodedId, table] of tables) {
    const id = decode(encodedId);
    const body = table.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1];
    assert.ok(body, `Case ${id} is missing its result rows.`);
    const rows = [...body.matchAll(/<tr>/g)];
    const results = [...body.matchAll(
      /<tr>\s*<th scope="row">([^<]*)<\/th>\s*<td><span class="status status-([a-z]+)">([^<]*)<\/span>\s*<span class="count">([^<]*)<\/span><\/td>\s*<td class="run">(?:<span>([^<]*)<\/span>)?(?:\s*<time datetime="([^"]+)">([^<]*)<\/time>)?(?:<small class="note">([^<]*)<\/small>)?<\/td>\s*<\/tr>/g,
    )];
    assert.equal(results.length, rows.length, `Case ${id} has a malformed result row.`);
    assert.deepEqual(results.map(row => decode(row[1])), clientNames,
      `Case ${id} has missing, extra, or reordered clients.`);

    for (const [, name, style, status, count, version, date, displayDate, note] of results) {
      const client = decode(name);
      const cell = Object.hasOwn(scores.clients, client) ? scores.clients[client][id] : undefined;
      const label = `${client}, case ${id}`;
      assert.equal(status, cell?.status ?? 'UNTESTED', `${label} status`);
      assert.equal(style, status.toLowerCase(), `${label} status styling`);
      assert.equal(count, `${cell?.passed ?? 0}/${cell?.runs ?? 0}`, `${label} passed/runs`);
      assert.equal(decode(version ?? ''), cell?.version ?? '', `${label} client version`);
      assert.equal(decode(date ?? ''), cell?.date ?? '', `${label} run timestamp`);
      assert.equal(decode(displayDate ?? ''), cell?.date?.slice(0, 10) ?? '', `${label} run date`);
      assert.equal(decode(note ?? ''), cell?.public_note ?? '', `${label} note`);
      checked++;
    }
  }
  console.log(`Checked ${checked} results across ${tables.length} cases against results/scoreboard.json.`);
} catch (error) {
  console.error(`Scoreboard check failed: ${error.message}`);
  process.exitCode = 1;
}
