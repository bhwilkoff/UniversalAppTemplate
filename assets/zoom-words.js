// What a person reads in Zoom says Zoom (Ben, December 12, 2026: "no mention of
// Google Meet in any of the interface elements that show up for Zoom"). Meet
// and the site keep their words: this file does nothing outside a page opened
// with in=zoom. Each entry is one of our own sentences, exact, so a leader's
// own slide text is never touched (no word-for-word swaps).
(function (root) {
  'use strict';
  var MAP = [
    ['This call’s settings stop add-ons here. Turn on Let contributors share add-on activities in host controls.', 'This meeting’s settings stop apps here. Ask the host to allow apps.'],
    ['The stage is already open in this call. To see it, press Join activity at the top right of Meet.', 'The stage is already open in this meeting. To see it, open Human Shaped Sessions from Apps in the meeting toolbar.'],
    ['Meet did not say which call this is. Close the panel and open it again.', 'Zoom did not say which meeting this is. Close the panel and open it again.'],
    ['Anyone in the call without it open presses the activity icon at the top right of Meet, then Join activity.', 'Anyone without it open can open Human Shaped Sessions from Apps in the meeting toolbar.'],
    ['Everyone’s panel is open, with no main stage. Ask everyone to press Join activity.', 'Everyone’s panel is open, with no shared stage. Ask everyone to open Human Shaped Sessions from Apps.'],
    ['Meet would not open the panels: ', 'Zoom would not open the panels: '],
    ['The main stage is open. Ask everyone to press the activity icon at the top right of Meet, then Join activity.', 'The stage is open. Ask everyone to open Human Shaped Sessions from Apps in the meeting toolbar.'],
    ['Human Shaped closes for everyone, and a screen share gets the whole window. Afterward everyone presses Join activity.', 'Human Shaped closes for everyone, and a screen share gets the whole window. Afterward everyone opens Human Shaped Sessions again from Apps.'],
    ['Meet would not close it: ', 'Zoom would not close it: '],
    ['. Meet’s own End activity, at the top right, does the same.', '. Stop, at the top of the stage, does the same.'],
    ['This add-on is not set up yet', 'This app is not set up yet'],
    ['Google could not make the calls. Paste a Meet link for each room.', 'Zoom could not make the rooms.'],
    [' more Meet link', ' more room link'],
    ['Everything said in the Meet panel’s chat during class is here', 'Everything said in the meeting’s chat during class is here'],
    ['Your room is its own Meet call. Join it here, then open Human Shaped there from Meeting tools, Add-ons.', 'Your room is its own Zoom room. Join it here, then open Human Shaped Sessions there from Apps.'],
    ['Tell everyone: the Human Shaped icon at the top right of Meet, then Join activity (or Install and join, the first time).', 'Tell everyone: open Human Shaped Sessions from Apps in the meeting toolbar.'],
    ['Add Human Shaped to Google Meet', 'Add Human Shaped Sessions to Zoom'],
    ['Add-on not seen in Meet', 'App not seen in Zoom'],
    ['Open it in a Meet call', 'Open it in a Zoom meeting'],
    ['Meet shares who came only for calls Human Shaped made.', 'Zoom shares who came only for meetings Human Shaped made.'],
    ['Sessions you made for Google Meet with Human Shaped. Each is a file you own.', 'Sessions you made with Human Shaped. Each is a file you own.'],
    ['Google Meet did not make a call.', 'Zoom did not make a meeting.'],
    ['Not a Meet record', 'Not a Zoom record'],
    ['Not a Meet call', 'Not a Zoom meeting'],
    ['Meet did not name the call', 'Zoom did not name the meeting'],
    ['Open this in Google Meet to use the main stage.', 'Open this from Apps in the meeting toolbar to use the stage.'],
    ['Connect Google Drive and Meet', 'Connect Google Drive'],
    ['Use Share screen at the foot of the Meet window.', 'Use Share at the foot of the Zoom window.'],
    ['A Meet link for each room, one per line', 'A link for each room, one per line'],
    ['Paste a Meet link for each room.', 'Paste a link for each room.'],
    ['Without the add-on, open', 'Without the app, open'],
    ['Without the add-on', 'Without the app'],
    ['These tools are free in a Zoom meeting or any Google Meet call.', 'These tools are free in any Zoom meeting.'],
    ['Human Shaped also keeps what happens in the add-on and uses', 'Human Shaped also keeps what happens in the app and uses'],
    ['. Choose the Meet tab instead, so the call’s sound comes with it.', '. Choose the Zoom window instead, so the meeting’s sound comes with it.'],
    ['The Meet tab came without its sound. Choose it again with “Also share tab audio” turned on.', 'The Zoom window came without its sound. Choose it again with sound sharing turned on.'],
    ['That link is too long to be a Meet link.', 'That link is too long.'],
    ['Paste the room’s Meet link, which starts with https://, and its spaces/ name if setup printed one.', 'Paste the room’s link, which starts with https://.'],
    ['A room needs its Meet link, which starts with https://.', 'A room needs its link, which starts with https://.'],
    ['To put the card on the main stage of everyone’s Meet, open ', 'To put the card on the stage of everyone’s Zoom, open '],
    ['Three people is the most the stage holds, as many as Meet can pin for everyone.', 'Three people is the most the stage holds.'],
    ['Then pin them for everyone in Meet.', 'Then pin them for everyone in Zoom.'],
    ['because Meet does not let this panel record. It shows the notice to read aloud, records the Meet tab you choose,', 'because Zoom does not let this panel record. It shows the notice to read aloud, records the Zoom window you choose,'],
    ['Go back to the session’s own Meet call.', 'Go back to the session’s own Zoom meeting.'],
    ['Meet on a phone does not show pins, so these are the people talking.', 'Zoom on a phone may not show pins, so these are the people talking.'],
    ['These tools are free in any Google Meet call.', 'These tools are free in any Zoom meeting.'],
    ['Meet name', 'Zoom name'],
    ['Meet’s own Present', 'Zoom’s own Share'],
    ['Teach this call together.', 'Teach this meeting together.'],
    ['It appears here when someone in the call starts it.', 'It appears here when someone in the meeting starts it.'],
    ['The copy could not open. Allow pop-ups for this call and try again.', 'The copy could not open. Allow pop-ups for this meeting and try again.'],
    ['Closed. Your answers leave with the room when the call ends.', 'Closed. Your answers leave with the room when the meeting ends.'],
    ['Free, with no account. Nothing is kept after the call.', 'Free, with no account. Nothing is kept after the meeting.'],
    ['Then leave this call, and open Human Shaped in your room.', 'Then leave this meeting, and open Human Shaped in your room.'],
    ['the Human Shaped panel beside the call.', 'the Human Shaped panel beside the meeting.'],
    ['Come back to the main call', 'Come back to the main meeting'],
    ['Back to the main call', 'Back to the main meeting'],
    ['Human Shaped in Meet', 'Human Shaped Sessions'],
    ['Open this in Google Meet™', 'Open this from Apps in your Zoom meeting'],
    ['Open this in Google Meet', 'Open this from Apps in your Zoom meeting'],
    ['If the panel is closed, press the activity icon at the top right of Meet.', 'If the panel is closed, open Human Shaped Sessions from Apps.'],
    ['and keep it beside Meet.', 'and keep it beside Zoom.'],
    ['That is not a Meet code. It has three letters, four, and three, like abc-defg-hij.', 'That is not a room code. It has three letters, four, and three, like abc-defg-hij.'],
    ['Keep Meet open for the call’s sound and video.', 'Keep Zoom open for the meeting’s sound and video.'],
    ['The Human Shaped side panel inside Google Meet: the session\'s run of show, with the current scene and everything it needs.', 'The Human Shaped side panel inside Zoom: the session\'s run of show, with the current scene and everything it needs.'],
    ['The Human Shaped main stage inside Google Meet, meant to be presented to the whole cohort.', 'The Human Shaped stage inside Zoom, meant to be presented to the whole cohort.'],
    ['An open room\'s main stage and panel, for anyone in the call on a phone or without the add-on.', 'An open room\'s stage and panel, for anyone in the meeting on a phone or without the app.'],
    // Zoom has no "main stage": it has a shared stage.
    ['You and the people you share this file with to edit. It never reaches the main stage.', 'You and the people you share this file with to edit. It never reaches the stage.'],
    ['Open everyone’s panel, without a main stage', 'Open everyone’s panel, without a stage'],
    ['Put it on the main stage', 'Put it on the stage'],
    ['Show this part on the main stage again', 'Show this part on the stage again'],
    ['Put the board on the main stage', 'Put the board on the stage'],
    ['The main stage is closed.', 'The stage is closed.'],
    ['The main stage did not open.', 'The stage did not open.'],
    ['The main stage did not open: ', 'The stage did not open: '],
    [', on the main stage.', ', in this meeting.'],
    ['Follow along on the main stage.', 'Follow along in this meeting.'],
    ['No main stage is open', 'No shared stage is open'],
    ['Open this in Google Meet to use the main stage.', 'Open this from Apps in the meeting toolbar to use the stage.'],
    ['A shared whiteboard on the main stage that anyone can draw on.', 'A shared whiteboard on the stage that anyone can draw on.'],
    ['A website fills the main stage for everyone.', 'A website fills the stage for everyone.'],
    ['A countdown on the main stage while people work.', 'A countdown on the stage while people work.'],
    ['A pause, with the clock on the main stage.', 'A pause, with the clock on the stage.'],
    [', live on the main stage.', ', live on the stage.'],
    [' template, live on the main stage.', ' template, live on the stage.'],
    ['The board, blank, live on the main stage.', 'The board, blank, live on the stage.'],
    [' minutes on the main stage.', ' minutes on the stage.'],
    ['On the main stage for everyone.', 'On the stage for everyone.'],
    ['The part where everyone draws and writes together in one shared space, shown on the main stage.', 'The part where everyone draws and writes together in one shared space, shown on the stage.'],
    ['One person shows their work on the main stage, and the audience responds.', 'One person shows their work on the stage, and the audience responds.'],
    ['Who is ready to present, in the order they asked. Put one on the main stage when it is their turn.', 'Who is ready to present, in the order they asked. Put one on the stage when it is their turn.'],
    ['You are presenting. Everyone sees your work on the main stage.', 'You are presenting. Everyone sees your work on the stage.'],
    ['The main stage shows the slides, once there are any.', 'The stage shows the slides, once there are any.'],
    ['What the main stage says', 'What the stage says'],
    ['Your own main stage shows this as you type. Everyone else sees it when you choose Show it to everyone.', 'Your own stage shows this as you type. Everyone else sees it when you choose Show it to everyone.'],
    ['To put the card on the main stage of everyone’s Meet, open ', 'To put the card on the stage of everyone’s Zoom, open '],
    [' Also show it on the main stage', ' Also show it on the stage'],
    ['Until the main stage is open, this button opens it. Then it moves everyone: the next slide, then the next part.', 'Until the stage is open, this button opens it. Then it moves everyone: the next slide, then the next part.'],
    ['Open the main stage, and everyone who joins sees the class.', 'Open the stage, and everyone who joins sees the class.'],
    ['Put the path on the main stage', 'Put the path on the stage'],
    ['Take it off the main stage', 'Take it off the stage'],
    ['Take the welcome off the main stage', 'Take the welcome off the stage'],
    ['Put the welcome on the main stage', 'Put the welcome on the stage'],
    ['Put the rooms on the main stage', 'Put the rooms on the stage'],
    ['Take the rooms off the main stage', 'Take the rooms off the stage'],
    ['Asked, and on the main stage.', 'Asked, and on the stage.'],
    ['Everyone’s panel is open, with no main stage. Ask everyone to press Join activity.', 'Everyone’s panel is open, with no shared stage. Ask everyone to open Human Shaped Sessions from Apps.'],
    ['The main stage is open. Ask everyone to press the activity icon at the top right of Meet, then Join activity.', 'The stage is open. Ask everyone to open Human Shaped Sessions from Apps in the meeting toolbar.'],
    ['The main stage is closed. To bring it back, open Human Shaped from Meeting tools.', 'The stage is closed. To bring it back, open Human Shaped from Meeting tools.'],
    ['An open room\'s main stage and panel, for anyone in the call on a phone or without the add-on.', 'An open room\'s stage and panel, for anyone in the meeting on a phone or without the app.'],
    ['Human Shaped on the main stage', 'Human Shaped on the stage'],
    ['The Human Shaped main stage inside Google Meet, meant to be presented to the whole cohort.', 'The Human Shaped stage inside Zoom, meant to be presented to the whole cohort.'],
    ['The main stage shows ', 'The stage shows ']
  ];
  // Short labels: swapped only when they are the whole text, never inside a sentence a leader wrote.
  var WHOLE = {
    'Open the main stage': 'Open the stage',
    'Close the main stage': 'Close the stage',
    'Main stage': 'Stage',
    'The main stage': 'The stage',
    'On the main stage': 'On the stage',
    'Opening the main stage…': 'Opening the stage…',
    'Closing the main stage…': 'Closing the stage…'
  };
  MAP.sort(function (a, b) { return b[0].length - a[0].length; });

  function say(s) {
    if (typeof s !== 'string' || !s) return s;
    var bare = s.trim();
    if (Object.prototype.hasOwnProperty.call(WHOLE, bare)) return s.replace(bare, WHOLE[bare]);
    for (var i = 0; i < MAP.length; i++) if (s.indexOf(MAP[i][0]) !== -1) s = s.split(MAP[i][0]).join(MAP[i][1]);
    return s;
  }

  function inZoom() {
    var re = /[?&](in|from)=zoom(&|$)/;
    try { if (re.test(location.search)) return true; } catch (e) {}
    try { return window.parent !== window && re.test(window.parent.location.search); } catch (e) { return false; }
  }

  var ATTRS = ['title', 'aria-label', 'placeholder', 'alt', 'content'];
  function fixNode(n) {
    if (n.nodeType === 3) {
      var p = n.parentNode && n.parentNode.nodeName;
      if (p === 'SCRIPT' || p === 'STYLE' || p === 'TEXTAREA') return;
      var t = say(n.nodeValue); if (t !== n.nodeValue) n.nodeValue = t;
    } else if (n.nodeType === 1) {
      if (n.nodeName === 'SCRIPT' || n.nodeName === 'STYLE') return;
      for (var i = 0; i < ATTRS.length; i++) {
        var v = n.getAttribute && n.getAttribute(ATTRS[i]);
        if (v) { var w = say(v); if (w !== v) n.setAttribute(ATTRS[i], w); }
      }
      for (var c = n.firstChild; c; c = c.nextSibling) fixNode(c);
    }
  }

  function install() {
    if (!inZoom()) return;
    var t = say(document.title); if (t !== document.title) document.title = t;
    fixNode(document.documentElement);
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'characterData') fixNode(m.target);
        else if (m.type === 'attributes') fixNode(m.target);
        else for (var j = 0; j < m.addedNodes.length; j++) fixNode(m.addedNodes[j]);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  var api = { MAP: MAP, say: say, inZoom: inZoom, install: install };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ZoomWords = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install); else install();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
