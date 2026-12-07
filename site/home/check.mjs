import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { renderHomepage } from './build.mjs';
import { escapeHtml, loadData, read } from './data.mjs';

function getAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match?.slice(1).find(value => value !== undefined);
}

try {
  const data = loadData();
  const { checks, scores } = data;
  const html = read('../index.html');
  assert.ok(html === renderHomepage(data), 'site/index.html is stale. Run node site/home/build.mjs.');
  const css = read('../home.css');
  const steps = html.match(/<ol class="steps"[^>]*>([\s\S]*?)<\/ol>/)?.[1] ?? '';
  const stepItems = [...steps.matchAll(/<li>([\s\S]*?)<\/li>/g)];
  assert.equal(stepItems.length, 7, 'Expected seven step cards.');
  assert.match(stepItems[0][1], /<h3>Add the server<\/h3>\s*<p>Your agent connects to the app\.<\/p>/);
  assert.ok(html.includes(`<h3>${stepItems.length} steps. ${checks.length} ways to break them.</h3>`),
    'The checks heading must match the number of steps and checks.');

  const items = html.match(/<ol class="checks">([\s\S]*?)<\/ol>/)?.[1] ?? '';
  assert.deepEqual([...items.matchAll(/<li data-case="([^"]+)">([^<]*)<\/li>/g)].map(([, id, copy]) => [id, copy]),
    checks.map(check => [escapeHtml(check.case), escapeHtml(check.text)]),
    'The published checks differ from checks.json.');
  assert.equal([...items.matchAll(/<li\b/g)].length, checks.length, 'Unexpected extra check.');

  assert.ok(html.includes('<p class="helper check-note">Sleep and wake needs a real sleep, so only some tools have a result.</p>'),
    'Missing the sleep and wake note under the checks.');
  assert.ok(html.includes("<p class=\"helper\">More tools are on the scoreboard. Some haven't been tested yet.</p>"),
    'Missing the scoreboard helper line.');
  assert.doesNotMatch(html, /Other tools go on the board/, 'The old scoreboard helper line is still there.');
  assert.deepEqual(checks.map(check => check.case), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'],
    'checks.json must list cases A to L, including K.');

  const cards = [...html.matchAll(/<article class="score-card[^"]*">([\s\S]*?)<\/article>/g)];
  assert.equal(cards.length, scores.length, 'Expected exactly two score cards.');
  for (const [index, { name, passed, total }] of scores.entries()) {
    const [, card] = cards[index];
    assert.ok(card.includes(`<h3>${escapeHtml(name)}</h3>`), `Missing score card for ${name}.`);
    assert.ok(card.includes(`<p class="score">${passed}/${total}</p>`), `Incorrect score for ${name}.`);
    assert.ok(card.includes(`<p class="score-caption">passed ${passed} of ${total} cases</p>`),
      `Incorrect caption for ${name}.`);
  }

  assert.match(html, /<footer\b[\s\S]*?<p>Made by Mandala Reps\. Built by <a href="https:\/\/mandalarules\.com">Anthony Mandala<\/a>\.<\/p>/);
  assert.doesNotMatch(html, /A Mandala Reps product|Mandala Rules|Someone connects your app|\b[45]\s*\/\s*7\b/i);
  assert.ok(!/[\u2013\u2014]|&(?:[mn]dash|#821[12]|#x201[34]);/iu.test(html + css),
    'The homepage HTML and CSS must use no em or en dashes.');
  const images = [...html.matchAll(/<img\b[^>]*>/gi)];
  assert.ok(images.length, 'Missing the hero image.');
  for (const [tag] of images) {
    const decorative = getAttribute(tag, 'alt') === '' && getAttribute(tag, 'aria-hidden') === 'true';
    assert.ok(decorative || getAttribute(tag, 'alt')?.trim(), 'Every image needs alt text (or alt="" plus aria-hidden).');
    for (const name of ['width', 'height']) {
      assert.match(getAttribute(tag, name) ?? '', /^[1-9]\d*$/, `Every image needs a positive ${name}.`);
    }
  }
  const remoteUrl = /^(?:https?:)?\/\//i;
  for (const [tag] of html.matchAll(/<(?:link|script)\b[^>]*>/gi)) {
    if (/^<script/i.test(tag) || /\b(?:stylesheet|preload|modulepreload|preconnect|dns-prefetch)\b/i.test(getAttribute(tag, 'rel') ?? '')) {
      assert.doesNotMatch((getAttribute(tag, 'src') ?? getAttribute(tag, 'href') ?? '').trim(), remoteUrl);
    }
  }
  for (const [, url] of (css + html).matchAll(/(?:url\(\s*['"]?|@import\s+['"])([^\s'")]+)/gi)) {
    assert.doesNotMatch(url, remoteUrl, 'Styles and fonts must be served locally.');
  }

  // Every built page: no dashes, the shared footer, the Privacy link.
  for (const page of ['../index.html', '../scoreboard/index.html', '../privacy/index.html']) {
    const built = read(page);
    assert.ok(!/[\u2013\u2014]|&(?:[mn]dash|#821[12]|#x201[34]);/iu.test(built), `${page} has an em or en dash.`);
    assert.match(built, /<p>Made by Mandala Reps\. Built by <a href="https:\/\/mandalarules\.com">Anthony Mandala<\/a>\.<\/p>\s*<a href="\/privacy\/">Privacy<\/a>/,
      `${page} is missing the footer line or Privacy link.`);
    assert.doesNotMatch(built, /A Mandala Reps product|Mandala Rules/i, `${page} has banned footer wording.`);
    // Logo: browser-tab icons, home-screen icon, and the small mark beside the wordmark.
    for (const link of [
      '<link rel="icon" href="/favicon.ico" sizes="any">',
      '<link rel="icon" type="image/svg+xml" href="/assets/logo/ssi-mark.svg">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/assets/logo/favicon-32.png">',
      '<link rel="icon" type="image/png" sizes="16x16" href="/assets/logo/favicon-16.png">',
      '<link rel="apple-touch-icon" href="/assets/logo/apple-touch-icon.png">',
    ]) assert.ok(built.includes(link), `${page} is missing ${link}`);
    assert.doesNotMatch(built, /<link rel="icon"[^>]*badge\.svg/, `${page} still uses the old badge favicon.`);
    assert.ok(built.includes('<a class="wordmark" href="/"><img class="wordmark-mark" src="/assets/logo/ssi-mark.svg" alt="" aria-hidden="true" width="36" height="36">Still Signed In</a>'),
      `${page} is missing the header mark beside the wordmark.`);
    for (const [, href] of built.matchAll(/<(?:link|img)\b[^>]*?(?:href|src)="(\/(?:favicon\.ico|assets\/logo\/[^"]+))"/g)) {
      assert.ok(existsSync(new URL(`../${href.slice(1)}`, import.meta.url)), `${page} links ${href}, which does not exist.`);
    }
  }
  for (const file of ['favicon.ico', 'assets/logo/ssi-mark.svg', 'assets/logo/favicon-16.png', 'assets/logo/favicon-32.png',
    'assets/logo/apple-touch-icon.png', 'assets/logo/icon-512.png']) {
    assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), `Missing site/${file}.`);
  }
  for (const sheet of ['../home.css', '../scoreboard/scoreboard.css']) {
    assert.ok(!/[\u2013\u2014]/u.test(read(sheet)), `${sheet} has an em or en dash.`);
  }

  console.log(`Homepage checks passed: ${scores.map(({ name, passed, total }) => `${name} ${passed}/${total}`).join(', ')}; ${checks.length} checks in order; homepage, scoreboard and privacy pass the dash and footer checks.`);
} catch (error) {
  console.error(`Homepage check failed: ${error.message}`);
  process.exitCode = 1;
}
