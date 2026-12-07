import { readFileSync } from 'node:fs';
const css0 = () => readFileSync(new URL('./scoreboard.css', import.meta.url), 'utf8');
import assert from 'node:assert/strict';
import { caseTitle, isPartial, loadScoreboard, renderBadge, renderScoreboard, sharedUntested, summarize, textWidth } from './build.mjs';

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

  // The page and badge must be exactly what build.mjs makes from today's data.
  const loaded = loadScoreboard();
  assert.ok(html === renderScoreboard(loaded), 'site/scoreboard/index.html is stale. Run node site/scoreboard/build.mjs.');
  const summary = summarize(loaded.data);
  assert.equal(read('../badge.svg'), renderBadge(summary), 'site/badge.svg is stale. Run node site/scoreboard/build.mjs.');

  // Client summary cards: one per client, in table order, with status-based math.
  const cards = [...html.matchAll(/<article class="client-card[^"]*" data-client="([^"]*)">([\s\S]*?)<\/article>/g)];
  assert.deepEqual(cards.map(([, name]) => decode(name)), clientNames, 'Client cards are missing, extra, or reordered.');
  const shared = sharedUntested(summary, scores.cases);
  const n = scores.cases.length;
  for (const [index, row] of summary.entries()) {
    const { client, tally, passed, total } = row;
    const card = cards[index][2];
    const expectedPassed = scores.cases.filter(({ id }) => scores.clients[client]?.[id]?.status === 'PASS').length;
    const expectedTotal = scores.cases.filter(({ id }) =>
      ['PASS', 'FAIL', 'INCOMPLETE'].includes(scores.clients[client]?.[id]?.status)).length;
    assert.equal(passed, expectedPassed, `${client} pass count`);
    assert.equal(total, expectedTotal, `${client} counted cases`);
    if (total && isPartial(row, scores.cases, shared)) {
      assert.ok(card.includes(`<p class="client-score">${passed}/${n}</p>`), `${client} partial card score`);
      assert.ok(card.includes(`<p class="client-caption">passed ${passed} of ${n} cases</p>`), `${client} partial card caption`);
      assert.ok(!card.includes(`>${passed}/${total}<`), `${client} partial card must not show a bare ${passed}/${total}`);
    } else if (total) {
      assert.ok(card.includes(`<p class="client-score">${passed}/${total}</p>`), `${client} card score`);
      assert.ok(card.includes(`<p class="client-caption">passed ${passed} of ${total} cases</p>`), `${client} card caption`);
    } else {
      assert.ok(card.includes('<p class="client-score">Not tested yet</p>'), `${client} card should say not tested`);
      assert.ok(!card.includes('client-reason'), `${client} card must not show an internal reason`);
    }
    for (const [status, n] of Object.entries(tally)) {
      const pill = `<span class="status status-${status.toLowerCase()}">${n} ${status}</span>`;
      assert.equal(card.includes(pill), n > 0, `${client} card ${status} pill`);
    }
  }

  // Known cards from Anthony's Dec 6 wording fix.
  const cardText = name => cards.find(([, c]) => decode(c) === name)?.[2] ?? '';
  for (const [name, score] of [['Claude Code', '10/12'], ['Codex', '5/12'], ['Grok Build terminal', '7/11'], ['opencode', '5/11'], ['Grok Bot', '6/11']]) {
    if (clientNames.includes(name)) assert.ok(cardText(name).includes(`<p class="client-score">${score}</p>`), `${name} card should stay ${score}`);
  }
  // Dec 6 evening results folded in: Antigravity ran 11 of 12 cases (6 pass, 5 fail, only K not run),
  // so it reads 6/11 like the other full-coverage cards. The two desktop apps are partial cards.
  for (const [name, score, caption] of [
    ['Antigravity', '6/11', 'passed 6 of 11 cases'],
    ['Grok Build desktop', '4/12', 'passed 4 of 12 cases'],
    ['Goose desktop', '5/12', 'passed 5 of 12 cases'],
  ]) {
    if (!clientNames.includes(name)) continue;
    const card = cardText(name);
    assert.ok(card.includes(`<p class="client-score">${score}</p>`), `${name} card should read ${score}`);
    assert.ok(card.includes(`<p class="client-caption">${caption}</p>`), `${name} caption should read ${caption}`);
    assert.ok(!card.includes(' tested</p>'), `${name} card must not use the old tested wording`);
  }
  const ag = scores.clients.Antigravity ?? {};
  for (const id of ['A', 'B', 'D', 'F', 'L']) {
    if (ag[id]) assert.ok(ag[id].status === 'FAIL' && ag[id].passed === 0 && ag[id].runs === 3, `Antigravity case ${id} should be FAIL 0/3`);
  }
  const gb = scores.clients['Grok Build desktop'];
  if (gb) {
    for (const id of ['G', 'J']) assert.ok(gb[id].status === 'FAIL' && gb[id].runs === 1, `Grok Build desktop case ${id} should be FAIL with 1 run`);
    for (const id of ['C', 'E', 'H', 'I']) assert.ok(gb[id].status === 'PASS' && gb[id].runs === 3, `Grok Build desktop case ${id} should be PASS 3/3`);
  }
  const gs = scores.clients['Goose desktop'];
  if (gs) {
    assert.ok(gs.C.status === 'PASS' && gs.C.runs === 3, 'Goose desktop case C should be PASS 3/3');
    for (const id of ['E', 'G', 'H', 'I']) assert.ok(gs[id].status === 'PASS' && gs[id].runs === 3, `Goose desktop case ${id} should be PASS 3/3`);
    assert.ok(gs.J.status === 'FAIL' && gs.J.runs === 3 && gs.J.passed === 0, 'Goose desktop case J should be FAIL 0/3');
  }
  const claude = scores.clients['Claude Code'];
  if (claude?.K) assert.ok(claude.K.status === 'PASS' && claude.K.runs === 3 && claude.K.passed === 3, 'Claude Code case K should be PASS 3/3');
  const codex = scores.clients.Codex;
  if (codex?.K) assert.ok(codex.K.status === 'INCOMPLETE' && codex.K.runs === 1 && codex.K.passed === 0, 'Codex case K should be INCOMPLETE 0/1');

  // Internal notes about who runs tests stay off the public page.
  for (const phrase of ['Needs Anthony', 'at the Mini', 'hangs after sign-in']) {
    assert.ok(!html.includes(phrase), `Internal phrase on the public page: ${phrase}`);
  }

  // Case headings: Joanna's line from checks.json where one exists, else the data name.
  const lines = new Map(JSON.parse(read('../home/checks.json')).map(({ case: id, text }) => [id, text]));
  const headings = [...html.matchAll(/<h3 id="title-([^"]+)"><span class="case-letter">[^<]*<\/span><span>([^<]*)<\/span><\/h3>/g)];
  assert.deepEqual(headings.map(([, id]) => decode(id)), scores.cases.map(({ id }) => id), 'Case headings are missing or reordered.');
  for (const [, id, text] of headings) {
    const item = scores.cases.find(c => c.id === decode(id));
    assert.equal(decode(text), lines.get(item.id) ?? item.name, `Case ${item.id} heading`);
    assert.equal(caseTitle(item), lines.get(item.id) ?? item.name, `Case ${item.id} title map`);
  }
  for (const id of lines.keys()) assert.ok(scores.cases.some(c => c.id === id), `checks.json case ${id} is not in scoreboard.json`);
  const k = scores.cases.find(({ id }) => id === 'K');
  if (k && !lines.has('K')) assert.equal(decode(headings.find(([, id]) => id === 'K')[2]), k.name, 'Case K keeps its data name');

  // Badge width grows with the label, and a longer score like 10/11 still fits.
  const badge = read('../badge.svg');
  const widthOf = svg => Number(svg.match(/^<svg[^>]* width="(\d+)"/)[1]);
  const label = badge.match(/<text x="\d+" y="15">([^<]*)<\/text><\/g>/)[1];
  assert.ok(widthOf(badge) >= Math.ceil(textWidth('Still Signed In')) + Math.ceil(textWidth(decode(label))) + 40, 'Badge is narrower than its text.');
  const wider = renderBadge(summary.map(row => row.client === 'Claude Code' ? { ...row, passed: 10, total: 120 } : row));
  assert.ok(widthOf(wider) > widthOf(badge), 'Badge width must grow when the score text grows.');

  // Privacy canonical and og:url keep the trailing slash.
  const privacy = read('../privacy/index.html');
  assert.ok(privacy.includes('<link rel="canonical" href="https://stillsignedin.com/privacy/">'), 'Privacy canonical needs the trailing slash.');
  assert.ok(privacy.includes('<meta property="og:url" content="https://stillsignedin.com/privacy/">'), 'Privacy og:url needs the trailing slash.');
  assert.doesNotMatch(css0(), /\.client-reason/, 'Unused .client-reason CSS is back.');

  // Case jump links must each land on a case section.
  const navIds = [...html.matchAll(/<a href="#case-([^"]+)"/g)].map(([, id]) => decode(id));
  assert.deepEqual(navIds, scores.cases.map(({ id }) => id), 'Case jump links differ from scoreboard.json.');
  for (const id of navIds) assert.ok(html.includes(`<article class="case" id="case-${id}">`), `Missing #case-${id}.`);

  // Copy rules shared with the homepage.
  assert.match(html, /<footer class="site-footer">[\s\S]*?<p>Made by Mandala Reps\. Built by <a href="https:\/\/mandalarules\.com">Anthony Mandala<\/a>\.<\/p>\s*<a href="\/privacy\/">Privacy<\/a>/,
    'Footer text or Privacy link is missing.');
  assert.ok(html.includes('<h2 id="rules-h">Read this first</h2>'), 'Missing the Read this first rules.');
  const css = read('./scoreboard.css');
  assert.ok(!/[\u2013\u2014]|&(?:[mn]dash|#821[12]|#x201[34]);/iu.test(html + css), 'No em or en dashes allowed.');
  assert.doesNotMatch(css, /color:\s*#fff|color:\s*white/i, 'No white text on color.');

  console.log(`Checked ${checked} results across ${tables.length} cases and ${cards.length} client cards against results/scoreboard.json.`);
} catch (error) {
  console.error(`Scoreboard check failed: ${error.message}`);
  process.exitCode = 1;
}
