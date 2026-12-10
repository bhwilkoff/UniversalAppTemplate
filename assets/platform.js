// The call a session runs in, whichever platform holds it (research/zoom/
// Z6-what-it-takes.md, "The seam"). Every open room, stage, and panel is keyed
// by a code shaped like a Meet code (abc-defg-hij). A Zoom meeting has a
// number instead, so it gets a code of its own in the same shape, always
// starting with "z", made from the meeting number alone: everyone in the same
// Zoom meeting lands in the same room, and a meeting used again (a personal
// meeting number) is the same room again, as a Meet link is.
(function (root) {
  var A = 'abcdefghijklmnopqrstuvwxyz';
  function zoomCode(meetingId) {
    var s = String(meetingId == null ? '' : meetingId).replace(/\D/g, '');
    if (!s || s.length > 13) return null;
    var n = BigInt(s), out = '';
    for (var i = 0; i < 9; i++) { out = A[Number(n % 26n)] + out; n = n / 26n; }
    if (n > 0n) return null;
    var c = 'z' + out;
    return c.slice(0, 3) + '-' + c.slice(3, 7) + '-' + c.slice(7);
  }
  function inZoom() { return !!(root.zoomSdk && typeof root.zoomSdk.config === 'function'); }
  var lib = { zoomCode: zoomCode, inZoom: inZoom };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.HSPlatform = lib;
})(typeof window !== 'undefined' ? window : globalThis);
