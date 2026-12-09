import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const W = createRequire(import.meta.url)('../../assets/prework-lib.js');

test('a typed address becomes a link item; anything else is refused', () => {
  assert.deepEqual(W.link('example.org/reading'), { kind: 'link', title: 'example.org', url: 'https://example.org/reading' });
  assert.equal(W.link('javascript:alert(1)'), null);
  assert.equal(W.link('not a link'), null);
});

test('items are cleaned: unsafe addresses dropped, titles trimmed, at most 12', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ kind: 'link', url: 'https://x.org/' + i }));
  assert.equal(W.clean(many).length, 12);
  assert.deepEqual(W.clean([{ kind: 'drive', id: 'abc', title: '  A   reading ', type: 'application/pdf', url: 'https://drive.google.com/file/d/abc/view' }, { url: 'data:text/html,x' }]),
    [{ kind: 'drive', title: 'A reading', url: 'https://drive.google.com/file/d/abc/view', id: 'abc', type: 'application/pdf' }]);
});

test('each kind has its icon from the sprite', () => {
  assert.equal(W.icon({ kind: 'link' }), 'link');
  assert.equal(W.icon({ kind: 'drive', type: 'application/vnd.google-apps.presentation' }), 'presentation');
  assert.equal(W.icon({ kind: 'drive', type: 'application/vnd.google-apps.spreadsheet' }), 'table');
  assert.equal(W.icon({ kind: 'drive', type: 'application/pdf' }), 'book-open-text');
});

test('the invitation lists each item with its address', () => {
  assert.deepEqual(W.lines([{ kind: 'link', title: 'Article', url: 'https://x.org/a' }]), ['• Article: https://x.org/a']);
});
