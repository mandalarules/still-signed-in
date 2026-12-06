import assert from 'node:assert/strict';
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
  assert.ok(html.includes(`<h3>${stepItems.length} steps, ${checks.length} ways to break them</h3>`),
    'The checks heading must match the number of steps and checks.');

  const items = html.match(/<ol class="checks">([\s\S]*?)<\/ol>/)?.[1] ?? '';
  assert.deepEqual([...items.matchAll(/<li data-case="([^"]+)">([^<]*)<\/li>/g)].map(([, id, copy]) => [id, copy]),
    checks.map(check => [escapeHtml(check.case), escapeHtml(check.text)]),
    'The published checks differ from checks.json.');
  assert.equal([...items.matchAll(/<li\b/g)].length, checks.length, 'Unexpected extra check.');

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
    assert.ok(getAttribute(tag, 'alt')?.trim(), 'Every image needs non-empty alt text.');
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

  console.log(`Homepage checks passed: ${scores.map(({ name, passed, total }) => `${name} ${passed}/${total}`).join(', ')}; ${checks.length} checks in order.`);
} catch (error) {
  console.error(`Homepage check failed: ${error.message}`);
  process.exitCode = 1;
}
