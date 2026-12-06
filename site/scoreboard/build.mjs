import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const source = 'results/scoreboard.json';
const input = readFileSync(new URL(`../../${source}`, import.meta.url), 'utf8');
const { generated, cases, clients, untested } = JSON.parse(input);
const output = new URL('./index.html', import.meta.url);
const snapshotHash = 'b5f82e7042ba866a23164b00f6ffc6119475fff85a90cddfd95ce109224375af';
const provenance = createHash('sha256').update(input).digest('hex') === snapshotHash
  ? ' · <code>trial/no-refresh-token</code> · <code>1cb3682</code>'
  : '';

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

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value).replace(/[&<>"']/g, char => entities[char]);
const clientRows = [...Object.entries(clients), ...untested.map(({ client }) => [client, {}])];
const blank = { status: 'UNTESTED', passed: 0, runs: 0 };
const hasRecordedResult = caseId => clientRows.some(([, results]) => results[caseId]?.runs > 0);
const tested = cases.filter(({ id }) => hasRecordedResult(id)).length;

function renderRow(client, { status, passed, runs, version, date, public_note: note }) {
  if (!['PASS', 'FAIL', 'INCOMPLETE', 'UNTESTED'].includes(status) ||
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

function renderCase({ id, name }) {
  if (!Object.hasOwn(explanations, id)) {
    throw new Error(`Add a plain-English explanation from docs/failure-cases.md for case ${id}.`);
  }
  const caseId = escape(id);
  return `      <article class="case" id="case-${caseId}">
        <div class="case-intro">
          <h3 id="title-${caseId}"><span class="case-letter">${caseId}</span><span>${escape(name)}</span></h3>
          <p>${escape(explanations[id])}</p>
        </div>
        <table aria-labelledby="title-${caseId}">
          <thead>
            <tr><th scope="col">Client</th><th scope="col">Result</th><th scope="col">Version &amp; date</th></tr>
          </thead>
          <tbody>
${clientRows.map(([client, results]) => renderRow(client, results[id] ?? blank)).join('\n')}
          </tbody>
        </table>
      </article>`;
}


function tally(results) {
  let pass = 0, fail = 0, incomplete = 0, untested = 0;
  for (const { id } of cases) {
    const status = (results[id] ?? blank).status;
    if (status === 'PASS') pass++;
    else if (status === 'FAIL') fail++;
    else if (status === 'INCOMPLETE') incomplete++;
    else untested++;
  }
  return { pass, fail, incomplete, untested };
}

function renderSummary([client, results]) {
  const { pass, fail, incomplete, untested } = tally(results);
  const tested = pass + fail > 0;
  const counts = tested
    ? `${pass} pass · ${fail} fail${incomplete ? ` · ${incomplete} incomplete` : ''} · ${untested} untested`
    : 'not tested';
  return `    <li class="${tested ? 'tested' : 'untested-client'}"><strong>${escape(client)}</strong> <span>${counts}</span></li>`;
}

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Client scoreboard · Still Signed In</title>
  <link rel="stylesheet" href="scoreboard.css">
  <link rel="icon" href="data:,">
</head>
<body>
  <header id="top">
    <p class="kicker"><a href="/">Still Signed In</a></p>
    <h1>Client scoreboard</h1>
    <p class="lede">How clients handle expired sign-ins and recover access. Results are from the project's own test server only.</p>
    <p class="coverage"><strong>${tested} of ${cases.length}</strong> cases had runs · <strong>${clientRows.length}</strong> client rows</p>
  </header>
  <main>
    <section class="rules" aria-label="How to read these results">
      <h2>Read this first</h2>
      <ul>
        <li><strong>Our own test server only.</strong> Every result comes from the project's own reference sign-in server (fake data, running locally). It says nothing about how any other MCP server behaves.</li>
        <li><strong>A case passes only at 3/3.</strong> Anything less than 3 of 3 is a FAIL, so 2/3 is a FAIL.</li>
        <li><strong>INCOMPLETE means no verdict yet.</strong> Some runs need a person to sign in by hand each time. Where we could not finish all 3 runs, the cell says INCOMPLETE and the note says what is missing. It is not a pass.</li>
        <li><strong>Not run means UNTESTED.</strong> UNTESTED is not a fail and not a pass. We simply have no result. Untested rows show 0/0.</li>
      </ul>
      <p class="sub">Rule as stored with the data: “A case passes only at 3/3 runs for that client and version. Badge and table show only what ran.”</p>
    </section>
    <section aria-label="Legend" class="legend">
      <span class="item"><span class="status status-pass">PASS</span> 3 of 3 runs passed</span>
      <span class="item"><span class="status status-fail">FAIL</span> fewer than 3 of 3</span>
      <span class="item"><span class="status status-incomplete">INCOMPLETE</span> not all runs done, no verdict</span>
      <span class="item"><span class="status status-untested">UNTESTED</span> not run, no result</span>
    </section>
    <section aria-labelledby="sum-h">
      <h2 id="sum-h">Clients</h2>
      <ul class="summary">
${clientRows.map(renderSummary).join('\n')}
      </ul>
    </section>
    <section aria-labelledby="cases-heading">
      <div class="section-heading">
        <h2 id="cases-heading">Failure cases</h2>
        <p>A case passes only at 3/3 runs for that client and version. Anything not run is <strong>UNTESTED</strong> (0/0). Counts show runs passed out of runs recorded.</p>
      </div>
      <nav class="case-nav" aria-label="Jump to a case">
        ${cases.map(({ id, name }) => `<a href="#case-${escape(id)}" aria-label="Case ${escape(id)}: ${escape(name)}">${escape(id)}</a>`).join('\n        ')}
      </nav>
      <div class="cases">
${cases.map(renderCase).join('\n')}
      </div>
    </section>
    <footer>
      <p>Data from <code>${source}</code>${provenance}<br>
        Generated <time datetime="${escape(generated)}">${escape(generated)}</time>.</p>
      <a href="/">Home</a> · <a href="#top">Back to top ↑</a>
    </footer>
  </main>
</body>
</html>
`;

writeFileSync(output, html);
console.log(`Built site/scoreboard/index.html (${cases.length} cases × ${clientRows.length} clients).`);
