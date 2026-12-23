// A dot or a mark can be placed without a pointer, and the picture keeps its
// description for someone who cannot see it (WCAG 2.1.1 and 1.1.1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeWindow } from './fixtures/mini-dom.mjs';

const at = (f) => fileURLToPath(new URL('../../' + f, import.meta.url));
const w = makeWindow();
['assets/panel-controls.js', 'assets/live-lib.js', 'assets/question-view.js'].forEach((f) => w.load(at(f)));
const key = (el, k, shiftKey) => { const e = new w.Event('keydown'); e.key = k; e.shiftKey = shiftKey; el.dispatchEvent(e); };
const plain = (x) => JSON.parse(JSON.stringify(x));

test('arrows move and Enter places a dot; Backspace takes it back', () => {
  let got = null;
  const f = w.QuestionView.dotField({ alt: 'A map of the school', max: 1, onChange: (m) => { got = m; } });
  const pic = f.el.querySelector('.dot-pic');
  assert.equal(pic.getAttribute('tabindex'), '0');
  assert.match(pic.getAttribute('aria-label'), /^A map of the school\./);
  key(pic, 'ArrowRight', true); key(pic, 'ArrowUp', false); key(pic, 'Enter');
  assert.deepEqual(plain(got).map((d) => [d.x.toFixed(2), d.y.toFixed(2)]), [['0.60', '0.48']]);
  assert.ok(pic.querySelector('.dot-ring'), 'the ring stays after a dot is placed');
  f.set(got, []);
  assert.ok(pic.querySelector('.dot-ring'), 'and after an update from the room');
  key(pic, 'Backspace');
  assert.deepEqual(plain(got), []);
});

test('Enter starts a line, arrows draw it, and Enter finishes it', () => {
  let got = null;
  const f = w.QuestionView.markField({ svg: '<svg viewBox="0 0 16 9"><text>Water cycle</text></svg>', onChange: (m) => { got = m; } });
  const pic = f.el.querySelector('.dot-pic');
  assert.match(pic.getAttribute('aria-label'), /^Water cycle\./);
  key(pic, 'Enter'); key(pic, 'ArrowRight', true); key(pic, 'ArrowDown', true); key(pic, 'Enter');
  assert.equal(got.length, 1);
  assert.ok(got[0].pts.length >= 3);
});

test('a picture that only shows answers takes no focus', () => {
  const f = w.QuestionView.dotField({ all: [{ x: 0.5, y: 0.5 }] });
  assert.equal(f.el.querySelector('.dot-pic').getAttribute('tabindex'), null);
});
