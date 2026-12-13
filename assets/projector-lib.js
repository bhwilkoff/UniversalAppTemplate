// What the projector page (/stage/) decides before it draws (research/inroom,
// the projector reading pass): how many of a long list fit the screen, and a
// shape for each table group so that no group is told apart by color alone.
// Pure, so a test can run it. Only the projector page loads this file.
(function (root) {
  // The most any list shows on the projector, so nothing ever runs off the
  // screen: the newest ideas, the newest group notes, the largest words.
  var CAPS = { notes: 12, debrief: 6, words: 24 };

  // Six marks, each its own outline, drawn in a 100 by 100 box. The color for
  // each is a token in projector.css (--pj-g0 to --pj-g5, the Okabe and Ito
  // pairs that stay apart for every kind of color blindness).
  var SHAPES = [
    'M50 8A42 42 0 1 1 49.99 8Z',
    'M12 12H88V88H12Z',
    'M50 8L92 90H8Z',
    'M50 6L94 50L50 94L6 50Z',
    'M27 10H73L96 50L73 90H27L4 50Z',
    'M38 8H62V38H92V62H62V92H38V62H8V38H38Z'
  ];

  // Which of the six a group's mark takes: A is the first, B the second, and a
  // number past 26 groups counts the same way.
  function groupIndex(mark) {
    var s = String(mark == null ? '' : mark).trim(), n;
    if (/^\d+$/.test(s)) n = Number(s) - 1;
    else if (/^[A-Za-z]$/.test(s)) n = s.toUpperCase().charCodeAt(0) - 65;
    else n = 0;
    return ((n % SHAPES.length) + SHAPES.length) % SHAPES.length;
  }

  // The newest n of a list, in the order they came, and how many were left out.
  function recent(list, n) {
    list = Array.isArray(list) ? list : [];
    var k = Math.max(0, Math.floor(Number(n) || 0));
    return { shown: k ? list.slice(-k) : [], more: Math.max(0, list.length - k) };
  }

  // The first n of a list already sorted by size, and how many were left out.
  function top(list, n) {
    list = Array.isArray(list) ? list : [];
    var k = Math.max(0, Math.floor(Number(n) || 0));
    return { shown: list.slice(0, k), more: Math.max(0, list.length - k) };
  }

  function moreText(n) { return 'and ' + n + ' more'; }

  var lib = { CAPS: CAPS, SHAPES: SHAPES, groupIndex: groupIndex, recent: recent, top: top, moreText: moreText };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.ProjectorLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
