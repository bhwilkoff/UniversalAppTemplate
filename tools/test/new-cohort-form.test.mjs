import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The new-cohort form and the Settings form share one markup (build step 7;
// research/cohorts/GOOGLE-COHORT-DESIGN.md, B3).
const pages = ['teach/new/index.html', 'teach/cohort/edit/index.html'].map((p) => [p, readFileSync(new URL('../../' + p, import.meta.url), 'utf8')]);

function fieldsets(html) {
  const out = [];
  for (const m of html.matchAll(/<fieldset class="q"([^>]*)>([\s\S]*?)<\/fieldset>/g)) {
    const modes = /data-modes="([^"]*)"/.exec(m[1]);
    const legend = /<legend>([\s\S]*?)<\/legend>/.exec(m[2]);
    out.push({ modes: modes ? modes[1].split(' ') : null, legend: legend ? legend[1].replace(/<[^>]+>/g, '') : '' });
  }
  return out;
}
const shown = (html, mode) => fieldsets(html).filter((f) => !f.modes || f.modes.includes(mode));

for (const [name, html] of pages) {
  test(name + ': the capacity hint is a sentence a person would say', () => {
    assert.ok(html.includes('The most people who can join. Leave it blank for no limit.'));
    assert.ok(!/Groups are three|multiple of three|Empty for no limit/.test(html));
  });
  test(name + ': a new cohort of your own is five questions, and the others keep eight', () => {
    const five = shown(html, 'new-custom').map((f) => f.legend);
    assert.ok(five[0].includes('What will people call it?') && five[1].includes('Who is it for?') && five[2].includes('How does it meet?'));
    assert.ok(five[3].includes('When is the first session?') && five[4].includes('Who can join?'));
    assert.equal(shown(html, 'new-custom').length, 5);
    assert.equal(shown(html, 'weekly').length, 8);
    assert.equal(shown(html, 'edit-custom').length, 8);
  });
  test(name + ': the first session defaults to a poll, and who can join to the link', () => {
    assert.match(html, /name="first" value="poll" checked/);
    assert.match(html, /name="who" value="link" checked/);
    assert.match(html, /name="suggest"/);
  });
  test(name + ': every mode named is one the script knows', () => {
    for (const m of html.matchAll(/data-modes="([^"]*)"/g)) for (const t of m[1].split(' ')) assert.ok(['weekly', 'new-custom', 'edit-custom'].includes(t), t);
  });
}

test('a leader reaches /teach/ from the sidebar: Overview is the first Leading item', async () => {
  const { readFileSync } = await import('node:fs');
  const site = readFileSync(new URL('../../assets/site.js', import.meta.url), 'utf8');
  const lead = site.slice(site.indexOf("var t = section('Leading');"));
  assert.match(lead.split('\n').slice(0, 3).join('\n'), /item\(t\.list, '\/teach\/', 'Overview'/, 'the first Leading item opens /teach/');
  assert.ok(!/item\(t\.list, '\/teach\/', 'Overview'/.test(site.slice(0, site.indexOf("var t = section('Leading');"))), 'negative control: not before the section exists');
});
