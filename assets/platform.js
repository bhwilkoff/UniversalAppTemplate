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
  // A Zoom breakout room's code, from Zoom's breakoutRoomId (a string such as
  // a UUID): "zz" and eight letters from a fixed hash, so it never equals a
  // meeting's code (whose second letter stays near "a" for real meeting
  // numbers) and every app in the same Zoom room lands in the same room.
  function hashCode(prefix, id) {
    var s = String(id == null ? '' : id).trim();
    if (!s) return null;
    var h = 2166136261 >>> 0, h2 = 5381 >>> 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h = Math.imul(h ^ c, 16777619) >>> 0;
      h2 = (Math.imul(h2, 33) + c) >>> 0;
    }
    var n = BigInt(h) * 4294967296n + BigInt(h2), out = '';
    for (var j = 0; j < 8; j++) { out = A[Number(n % 26n)] + out; n = n / 26n; }
    var c2 = prefix + out;
    return c2.slice(0, 3) + '-' + c2.slice(3, 7) + '-' + c2.slice(7);
  }
  function zoomBreakoutCode(roomId) { return hashCode('zz', roomId); }
  // The main meeting's UUID, which every role reads on every client; the
  // meeting number (zoomCode) is refused to participants on mobile
  // (measured December 10, 2026: code 80012, require_meeting_role).
  function zoomMeetingCode(meetingUUID) { return hashCode('zy', meetingUUID); }
  function inZoom() { return !!(root.zoomSdk && typeof root.zoomSdk.config === 'function'); }
  var lib = { zoomCode: zoomCode, zoomBreakoutCode: zoomBreakoutCode, zoomMeetingCode: zoomMeetingCode, inZoom: inZoom };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.HSPlatform = lib;
})(typeof window !== 'undefined' ? window : globalThis);
