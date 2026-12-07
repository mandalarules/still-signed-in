import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const source = 'results/scoreboard.json';

// Joanna's short case lines are the visible headings. A case without a line keeps its data name.
const checks = JSON.parse(readFileSync(new URL('../home/checks.json', import.meta.url), 'utf8'));
const caseTitles = new Map(checks.map(check => [check.case, check.text]));
export const caseTitle = ({ id, name }) => caseTitles.get(id) ?? name;
const snapshotHash = 'b5f82e7042ba866a23164b00f6ffc6119475fff85a90cddfd95ce109224375af';

// Plain-English summaries of docs/failure-cases.md, keyed by the source case ID.
const explanations = {
  A: 'When access expires without a refresh token, the client should start a new sign-in or clearly ask for one.',
  B: 'When two sessions try to renew access at once, both should keep working without a fresh sign-in.',
  C: 'When access expires earlier than advertised, the client should renew it and finish the tool call automatically.',
  D: 'After the server revokes access, the client should ask for a new sign-in or start one. The tool should work after that sign-in.',
  E: 'After a server restart clears access tokens, the client should renew access without a new sign-in.',
  F: 'When reusing a refresh token invalidates the whole set, the client should ask for or start a new sign-in and stop retrying the expired credentials.',
  G: 'After a temporary server error during refresh, the client should recover with the existing sign-in.',
  H: 'When the server takes five seconds to renew access, the client should wait and complete the call.',
  I: 'When the server keeps the same refresh token, the client should retain it so the next renewal works too.',
  J: 'The server uses HTTP 403 to signal expiry. The scoreboard counts a clear request to sign in again without a successful refresh as a failed run.',
  K: 'After the computer wakes, the client should finish or retry the refresh, or clearly ask the user to sign in again.',
  L: 'The server advertises and honors a 120-second lifetime. With no refresh token, the client should start a new sign-in or explicitly say one is required after expiry.',
};

export const STATUSES = ['PASS', 'FAIL', 'INCOMPLETE', 'UNTESTED'];
const COUNTED = new Set(['PASS', 'FAIL', 'INCOMPLETE']);
const blank = { status: 'UNTESTED', passed: 0, runs: 0 };
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = value => String(value).replace(/[&<>"']/g, char => entities[char]);

export function loadScoreboard() {
  const input = readFileSync(new URL(`../../${source}`, import.meta.url), 'utf8');
  return { input, data: JSON.parse(input) };
}

// One place for the per-client math, shared by build.mjs and check.mjs.
// P = cases with status PASS. T = cases with a PASS, FAIL or INCOMPLETE status.
export function summarize({ cases, clients, untested }) {
  const rows = [
    ...Object.entries(clients).map(([client, results]) => ({ client, results, reason: '' })),
    ...untested.map(({ client, reason }) => ({ client, results: {}, reason: reason ?? '' })),
  ];
  return rows.map(row => {
    const tally = { PASS: 0, FAIL: 0, INCOMPLETE: 0, UNTESTED: 0 };
    for (const { id } of cases) tally[(row.results[id] ?? blank).status]++;
    const total = cases.filter(({ id }) => COUNTED.has(row.results[id]?.status)).length;
    return { ...row, tally, passed: tally.PASS, total };
  });
}

function pill(status, text = status) {
  return `<span class="status status-${status.toLowerCase()}">${escape(text)}</span>`;
}

function renderRow(client, { status, passed, runs, version, date, public_note: note }) {
  if (!STATUSES.includes(status) ||
      !Number.isInteger(passed) || !Number.isInteger(runs) ||
      passed < 0 || passed > runs) {
    throw new Error(`Invalid result for ${client}: ${status} ${passed}/${runs}`);
  }
  return `          <tr>
            <th scope="row">${escape(client)}</th>
            <td><span class="status status-${status.toLowerCase()}">${status}</span>
              <span class="count">${passed}/${runs}</span></td>
            <td class="run">${version ? `<span>${escape(version)}</span>` : ''}${date ? `<time datetime="${escape(date)}">${escape(date.slice(0, 10))}</time>` : ''}${note ? `<small class="note">${escape(note)}</small>` : ''}</td>
          </tr>`;
}

function renderCase({ id, name }, rows) {
  const title = caseTitle({ id, name });
  if (!Object.hasOwn(explanations, id)) {
    throw new Error(`Add a plain-English explanation from docs/failure-cases.md for case ${id}.`);
  }
  const caseId = escape(id);
  return `      <article class="case" id="case-${caseId}">
        <div class="case-intro">
          <h3 id="title-${caseId}"><span class="case-letter">${caseId}</span><span>${escape(title)}</span></h3>
          <p>${escape(explanations[id])}</p>
        </div>
        <table aria-labelledby="title-${caseId}">
          <thead>
            <tr><th scope="col">Client</th><th scope="col">Result</th><th scope="col">Version and date</th></tr>
          </thead>
          <tbody>
${rows.map(({ client, results }) => renderRow(client, results[id] ?? blank)).join('\n')}
          </tbody>
        </table>
      </article>`;
}

// Cases no tested client has run yet, plus Case K (sleep/wake). K sleeps the host,
// so only some clients have a result. A card is "partial" when it also has untested
// cases outside this set. Clients that only skipped K still read like the other
// full-coverage cards (for example Antigravity stays 6/11).
export function sharedUntested(summary, cases) {
  const tested = summary.filter(({ total }) => total > 0);
  const nobodyRan = cases.filter(({ id }) =>
    tested.every(({ results }) => !COUNTED.has(results[id]?.status))).map(({ id }) => id);
  return new Set(['K', ...nobodyRan]);
}

export function isPartial({ results, total }, cases, shared) {
  return total > 0 && cases.some(({ id }) => !shared.has(id) && !COUNTED.has(results[id]?.status));
}

// Untested cards never show the stored reason: it is internal. The big score already says it.
function renderSummary(row, cases, shared) {
  const { client, tally, passed, total } = row;
  if (total === 0) {
    return `        <article class="client-card untested-client" data-client="${escape(client)}">
          <h3>${escape(client)}</h3>
          <p class="client-score">Not tested yet</p>
          <p class="client-pills">${pill('UNTESTED', `${tally.UNTESTED} UNTESTED`)}</p>
        </article>`;
  }
  const pills = STATUSES.filter(status => tally[status] > 0)
    .map(status => pill(status, `${tally[status]} ${status}`)).join(' ');
  const partial = isPartial(row, cases, shared);
  const score = partial ? `${passed}/${cases.length}` : `${passed}/${total}`;
  const caption = partial ? `passed ${passed} of ${cases.length} cases` : `passed ${passed} of ${total} cases`;
  return `        <article class="client-card" data-client="${escape(client)}">
          <h3>${escape(client)}</h3>
          <p class="client-score">${score}</p>
          <p class="client-caption">${caption}</p>
          <p class="client-pills">${pills}</p>
        </article>`;
}

// Rough Verdana 12px advance widths, so the badge grows with its label (a score like 10/11 never clips).
// Unknown characters use the widest common glyph so the estimate errs wide.
const GLYPH = { ' ': 4.2, '/': 5.1, '·': 4.8, '.': 4.8, i: 3.3, l: 3.3, I: 4.7, t: 4.7, f: 4.2, r: 5.1, j: 4.1 };
export const textWidth = text => [...text].reduce((sum, char) =>
  sum + (GLYPH[char] ?? (/[0-9a-z]/.test(char) ? 7.7 : 8.8)), 0);

export function renderBadge(summary) {
  const pick = name => summary.find(({ client }) => client === name);
  const parts = ['Claude Code', 'Codex'].map(name => {
    const row = pick(name);
    if (!row) throw new Error(`${name} is missing from the scoreboard.`);
    return `${name} ${row.passed}/${row.total}`;
  });
  const left = 'Still Signed In';
  const right = parts.join(' · ');
  const width = text => Math.ceil(textWidth(text)) + 20;
  const lw = width(left);
  const rw = width(right);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="22" role="img" aria-label="${escape(`${left}: ${right}`)}"><rect width="${lw}" height="22" fill="#E8C547"/><rect x="${lw}" width="${rw}" height="22" fill="#F4F0E6"/><rect x=".5" y=".5" width="${lw + rw - 1}" height="21" fill="none" stroke="#D4CFC3"/><g fill="#12141A" font-family="Verdana,DejaVu Sans,sans-serif" font-size="12"><text x="10" y="15">${escape(left)}</text><text x="${lw + 10}" y="15">${escape(right)}</text></g></svg>\n`;
}

export function renderScoreboard({ input, data } = loadScoreboard()) {
  const { generated, cases } = data;
  const summary = summarize(data);
  const shared = sharedUntested(summary, cases);
  const provenance = createHash('sha256').update(input).digest('hex') === snapshotHash
    ? ' · <code>trial/no-refresh-token</code> · <code>1cb3682</code>'
    : '';
  const tested = cases.filter(({ id }) => summary.some(({ results }) => results[id]?.runs > 0)).length;

  return `<!doctype html>
<!-- Generated by site/scoreboard/build.mjs from results/scoreboard.json. Do not edit by hand. -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Client scoreboard · Still Signed In</title>
  <meta name="description" content="Which coding agents stay signed in? Every client and every case, from our own test server. A pass is 3 clean runs out of 3.">
  <link rel="canonical" href="https://stillsignedin.com/scoreboard/">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" type="image/svg+xml" href="/assets/logo/ssi-mark.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/logo/favicon-32.png">
  <link rel="icon" type="image/png" sizes="16x16" href="/assets/logo/favicon-16.png">
  <link rel="apple-touch-icon" href="/assets/logo/apple-touch-icon.png">
  <link rel="stylesheet" href="../home.css">
  <link rel="stylesheet" href="scoreboard.css">
</head>
<body>
  <a class="skip" href="#main">Skip to the results</a>
  <header class="site-header" id="top">
    <div class="wrap header-row">
      <a class="wordmark" href="/"><img class="wordmark-mark" src="/assets/logo/ssi-mark.svg" alt="" aria-hidden="true" width="36" height="36">Still Signed In</a>
      <nav aria-label="Main navigation">
        <a href="/scoreboard/" aria-current="page">Scoreboard</a>
        <a href="/#install">Install</a>
        <a href="https://github.com/mandalarules/still-signed-in">GitHub</a>
      </nav>
    </div>
  </header>

  <main id="main">
    <section class="page-head wrap" aria-labelledby="page-title">
      <h1 id="page-title">Client scoreboard</h1>
      <p class="lead">How clients handle expired sign-ins and recover access. Results are from the project's own test server only.</p>
      <p class="coverage"><strong>${tested} of ${cases.length}</strong> cases had runs · <strong>${summary.length}</strong> client rows</p>
    </section>

    <section class="section" aria-labelledby="sum-h">
      <div class="wrap">
        <h2 id="sum-h">Clients</h2>
        <p class="lead">A pass is 3 clean runs out of 3.</p>
        <div class="client-grid">
${summary.map(row => renderSummary(row, cases, shared)).join('\n')}
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="rules-h">
      <div class="wrap rules">
        <h2 id="rules-h">Read this first</h2>
        <ul>
          <li><strong>Our own test server only.</strong> Every result comes from the project's own reference sign-in server (fake data, running locally). It says nothing about how any other MCP server behaves.</li>
          <li><strong>A case passes only at 3/3.</strong> Anything less than 3 of 3 is a FAIL, so 2/3 is a FAIL.</li>
          <li><strong>INCOMPLETE means no verdict yet.</strong> Some runs need a person to sign in by hand each time. Where we could not finish all 3 runs, the cell says INCOMPLETE and the note says what is missing. It is not a pass.</li>
          <li><strong>Not run means UNTESTED.</strong> UNTESTED is not a fail and not a pass. We simply have no result. Untested rows show 0/0.</li>
        </ul>
        <p class="sub">Rule as stored with the data: “${escape(data.rule)}”</p>
        <ul class="legend" aria-label="Legend">
          <li>${pill('PASS')} 3 of 3 runs passed</li>
          <li>${pill('FAIL')} fewer than 3 of 3</li>
          <li>${pill('INCOMPLETE')} not all runs done, no verdict</li>
          <li>${pill('UNTESTED')} not run, no result</li>
        </ul>
      </div>
    </section>

    <section class="section" aria-labelledby="cases-heading">
      <div class="wrap">
        <h2 id="cases-heading">Failure cases</h2>
        <p class="lead">A case passes only at 3/3 runs for that client and version. Anything not run is <strong>UNTESTED</strong> (0/0). Counts show runs passed out of runs recorded.</p>
        <nav class="case-nav" aria-label="Jump to a case">
          ${cases.map(item => `<a href="#case-${escape(item.id)}" aria-label="Case ${escape(item.id)}: ${escape(caseTitle(item))}">${escape(item.id)}</a>`).join('\n          ')}
        </nav>
        <div class="cases">
${cases.map(item => renderCase(item, summary)).join('\n')}
        </div>
        <p class="data-source">Data from <code>${source}</code>${provenance}<br>
          Generated <time datetime="${escape(generated)}">${escape(generated)}</time>. <a href="#top">Back to top</a></p>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="wrap footer-row">
      <p>Made by Mandala Reps. Built by <a href="https://mandalarules.com">Anthony Mandala</a>.</p>
      <a href="/privacy/">Privacy</a>
    </div>
  </footer>
</body>
</html>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const loaded = loadScoreboard();
  writeFileSync(new URL('./index.html', import.meta.url), renderScoreboard(loaded));
  writeFileSync(new URL('../badge.svg', import.meta.url), renderBadge(summarize(loaded.data)));
  const { cases, clients, untested } = loaded.data;
  console.log(`Built site/scoreboard/index.html (${cases.length} cases × ${Object.keys(clients).length + untested.length} clients) and site/badge.svg.`);
}
