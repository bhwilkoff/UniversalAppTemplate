// The panel's and the stage's words that depend on the kind of session
// (ADDON-DESIGN.md, "Words for the session in the call", December 4, 2026).
// Ben, December 4, 2026: "I don't know why we continue to use the language of
// 'show my app' in non-cohort sessions that likely have nothing to do with app
// development." One panel, one set of code: each place that says something
// different in a cohort's session and in an open room (any other call, a
// session from Drive included) takes its words from here, never from a
// conditional of its own.
//
// cohort: a weekly cohort's session on humanshaped.org, where learners build
// an app with AI. open: any teacher or facilitator, any subject, any group,
// with no accounts. An open room's words never name an app, GitHub, a
// cohort, or a repository; its "show" is about work, or a link to it.
// Tested in tools/test/panel-words.test.mjs.
(function (root) {
  var IN_ZOOM_WORDS = (function () { try { return /[?&](in|from)=zoom(&|$)/.test(location.search) || (window.parent !== window && /[?&](in|from)=zoom(&|$)/.test(window.parent.location.search)); } catch (e) { return false; } })();
  var WORDS = {
    cohort: {
      // Show your work, for a learner (addon.js drawMyApp, AddonLib.workSection).
      work: 'Show your work',
      workLink: 'Show my app to everyone',
      workLinkLine: 'Everyone gets their own copy to click in, when your site lets itself be shown inside another page.',
      workAddress: 'Your app’s address',
      workScreen: 'Share my screen',
      workRefused: 'Your app will not open inside another page, so share your screen instead.',
      workUnreachable: 'Your app’s address says not found right now, so check that it opens in a new tab, or share your screen instead.',
      workShown: 'Everyone is seeing your app.',
      // Show my work's three routes (ADDON-DESIGN.md, "Showing a learner's
      // app"), and why a link opens in a tab, said before anyone tries.
      routeStage: 'On everyone’s stage',
      routeTab: 'Everyone opens it in their own tab',
      routeScreen: 'Share my screen',
      workGo: 'Show my work',
      whyTab: function (why) { return { refuses: 'Your app will not open inside another page.', signin: 'Your app asks people to sign in, which works in a tab.', download: 'Your link is a download.', slow: 'Your app was slow to start.', unreachable: 'Your app’s address did not answer just now.' }[why] || ''; },
      tabShown: 'Everyone has your link to open.',
      // For the leader, about one person's link.
      theirRefused: function (whose) { return whose + '’s app will not open inside another page. Use Open in a new tab, or ask them to share their screen.'; },
      theirUnreachable: function (whose) { return whose + '’s address says not found. Ask them to check it opens, or to share their screen.'; },
      askedAddress: 'Asked for their app’s address'
    },
    open: {
      work: 'Show your work',
      workLink: 'Show a website',
      workLinkLine: 'Everyone gets their own copy to click in.',
      workAddress: 'The website’s address',
      workScreen: 'Share my screen',
      workRefused: 'That website will not open inside another page, so share your screen instead.',
      workUnreachable: 'That website says not found right now, so check that it opens in a new tab, or share your screen instead.',
      workShown: 'Everyone is seeing your work.',
      routeStage: 'On everyone’s stage',
      routeTab: 'Everyone opens it in their own tab',
      routeScreen: 'Share my screen',
      workGo: 'Show my work',
      whyTab: function (why) { return { refuses: 'That website will not open inside another page.', signin: 'That website asks people to sign in, which works in a tab.', download: 'That link is a download.', slow: 'That website was slow to start.', unreachable: 'That website did not answer just now.' }[why] || ''; },
      tabShown: 'Everyone has your link to open.',
      workOffer: 'Offer it',
      workChange: 'Change it',
      workOffered: 'Offered. Your leader chooses what goes on the stage.',
      theirRefused: function (whose) { return whose + '’s link will not open inside another page. Use Open in a new tab, or ask them to share their screen.'; },
      theirUnreachable: function (whose) { return whose + '’s link says not found. Ask them to check it opens, or to share their screen.'; },
      askedAddress: 'Asked for a link to their work',
      // The leader's tool that asks everyone for their work, and its button.
      askWork: 'Ask for work',
      askWorkButton: 'Ask everyone for their work',
      // Who runs the session (lexicon: leader, never host on screen).
      takeOver: 'Take over as leader',
      makeLeader: 'Make leader',
      pageFrom: 'A page from the leader',
      pageFailed: 'This page could not be loaded.',
      // A repository page with no website of its own, in Zoom: Zoom can only
      // show a website, so the stage says so (December 14, 2026).
      pageNoSiteInZoom: 'This page has no website of its own, and Zoom can only show a website. The leader can share their screen to show it.',
      // Before anyone starts.
      lobbyLine: 'Slides, questions, votes, websites, videos, and breakout rooms, for everyone here.',
      lobbyFree: 'Free, with no account. Nothing is kept after the call.',
      // A Drive session whose host keeps its record in the file (Ben's words,
      // December 4, 2026), shown to everyone only while that is on.
      keepsLine: 'The leader keeps this session’s answers in their Google Drive.',
      // Ending, said true for each case (real check, December 4, 2026): with
      // the record on and Drive connected, the record stays in the file;
      // otherwise nothing from the room is kept.
      endKeep: 'Yes, end it and keep the record',
      endKeepLine: 'The room closes for everyone. This session’s record stays in your Drive file.',
      endErase: 'Yes, end it and erase everything',
      endEraseLine: 'The room closes for everyone, and nothing from it is kept.',
      home: 'Your home',
      // A link pasted into Show a website that could not be shown.
      linkNotFound: 'That link cannot be found. It needs to be public.',
      linkNoAnswer: 'That site did not answer. Try again in a minute.',
      linkNoSite: 'That link has no website yet.',
      linkNoSiteInZoom: 'That link has no website of its own, and Zoom can only show a website. Share your screen instead.',
      linkNoFile: function (file) { return 'That link has no ' + file + '.'; },
      noSites: 'No sites yet.',
      // People who open the room's page instead of the add-on.
      withoutAddon: 'Without the add-on',
      withoutAddonOpen: 'Without the add-on, open',
      // The Go to your room card: in Meet's panel, the way to the room's own
      // call; on the room's own page (/room/), which is not a call, nothing
      // about leaving one (real call, December 4, 2026).
      roomGo: 'Then leave this call, and open Human Shaped in your room.',
      roomGoPage: '',
      // The stage when the session ends.
      endKicker: 'Made with Human Shaped',
      endTitle: 'Thank you for being here.',
      endLine: (function () { var z = false; try { z = /[?&](in|from)=zoom(&|$)/.test(location.search) || (window.parent !== window && /[?&](in|from)=zoom(&|$)/.test(window.parent.location.search)); } catch (e) {} return z ? 'These tools are free in any Zoom meeting.' : 'These tools are free in any Google Meet call.'; })(),
      endLink: IN_ZOOM_WORDS ? '' : 'Use it in your own call',
      // Where it goes: the page about the add-on and building a session
      // (PAGES.md, /meet/; Ben, December 4, 2026).
      endHref: '/meet/'
    }
  };
  function words(kind) { return WORDS[kind === 'cohort' ? 'cohort' : 'open']; }
  // The words an open room never shows (the rule in ADDON-DESIGN.md).
  var NEVER_OPEN = /\b(apps?|github|repositor(?:y|ies)|cohorts?)\b/i;
  // The open room's line about its stage when no part is up: only what is on
  // it (real call, December 4, 2026: a session with no slides was told its
  // slides were in Slides).
  // Named for what is up (real call, December 11, 2026: a workbook part said
  // the welcome was on the stage).
  var UP = { workbook: 'The workbook', video: 'The video', draw: 'The drawing', board: 'The ideas', page: 'The page', card: 'The card', slides: 'The slides', question: 'The question', answer: 'The answer', rooms: 'The rooms' };
  function stageLine(show, stageUp) {
    if (show === 'blank') return 'The stage is clear.';
    return stageUp ? (UP[show] || 'The welcome') + ' is on the stage.' : 'The main stage is closed.';
  }
  // A learner's line under what to do when nothing asks them for anything:
  // what is on the stage when that is not the leader's own (real call,
  // December 4, 2026: a picked answer was up and the panel still said "With
  // Ben Wilkoff, on the main stage."). Empty means the welcome's line holds.
  function followLine(show) {
    return show === 'answer' ? 'One answer is on the stage.' : '';
  }
  var lib = { WORDS: WORDS, words: words, NEVER_OPEN: NEVER_OPEN, stageLine: stageLine, followLine: followLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.PanelWords = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
