// The course's plan for each week, as the run of show a new cohort is
// made with (curriculum milestone C6): the five-part hour (CohortLib.PARTS)
// as scenes, with each week's own words in it: what each builder shows
// while everyone tries each app, what the leader watches for then, and the
// week's prepared questions. Once the template publishes
// docs/teaching/runs-of-show.json, that file wins over what is written
// here, scene by scene checked with ShowLib.problem; until then, and
// whenever the file is missing or does not fit, these defaults are used.
// Pure: no page, no network. Tested in tools/test/curriculum-lib.test.mjs.
// Words by Claude, awaiting Ben's review.
(function (root) {
  var SOURCE = 'https://raw.githubusercontent.com/bhwilkoff/UniversalAppTemplate/main/docs/teaching/runs-of-show.json';

  // Each week, as the template's docs/teaching/runs-of-show.json
  // publishes it (COURSE.md's week table and research note 06, which Ben
  // approved on October 7, 2026): the board its plan names (which the
  // five-part hour no longer places), what each builder shows while everyone
  // tries each app (`room`) and the leader's note on it (`watch`), and the
  // week's questions. This is only the fallback for when that file cannot be read, so it is copied
  // from it by tools/sync_curriculum_fallback.py, never written by hand;
  // tools/test/curriculum-lib.test.mjs checks the two still agree. The
  // questions' first is the one the closing question scene asks; every one
  // goes into the cohort's question bank, ready to ask instead.
  var WEEKS = {
    prep: {
      template: "questions",
      room: "Show your app's address, or where setup stopped, and say one thing in your life you wish worked differently.",
      watch: "Watch for anyone whose setup is still stuck, and fix one in front of everyone: it teaches the room how to ask their agent for help.",
      questions: [
        {"kind": "short", "prompt": "What do you hope your app will do for someone?"},
        {"kind": "scale", "prompt": "How ready do you feel to build?", "choices": ["Not ready yet", "Ready to build"], "points": 5},
        {"kind": "short", "prompt": "What did your agent do for you during setup that you expected to have to do yourself?"},
        {"kind": "choice", "prompt": "Where will you keep your noticing log this week?", "choices": ["A notes app on my phone", "Paper", "My app's note", "Somewhere else"]}
      ]
    },
    1: {
      template: "problem-tests",
      room: "Read three lines from your noticing log, say which one you keep coming back to, and why. Questions are about what happened, never about an app.",
      watch: "Watch for log lines that are already app ideas (\"an app that...\"), and steer back to what happened.",
      questions: [
        {"kind": "scale", "prompt": "How sure are you, right now, that someone besides you has this problem?", "choices": ["Not sure at all", "I could name them"], "points": 5},
        {"kind": "short", "prompt": "What questions do you still have?"},
        {"kind": "multi", "prompt": "Which of these does your problem statement do?", "choices": ["Starts from something that happens in my life", "Says what a better life would look like", "Names who else has it", "Never names a technology"]},
        {"kind": "rank", "prompt": "Which questions for your two conversations will tell you the most?", "choices": ["Tell me about the last time you...", "What did you try?", "What happened next?", "Who else deals with this?"]}
      ]
    },
    2: {
      template: "blank",
      room: "Read your problem statement and the version before it, then show your app: what the real data taught you, and what the person you talked to did with it.",
      watch: "Watch for a problem statement unchanged since week 1, for \"my friend liked it\" in place of what they did, and for a first version that grew past the smallest thing.",
      questions: [
        {"kind": "multi", "prompt": "Which of these belong in the data, so every platform gets them the same way? Choose every one.", "choices": ["A film's title and year", "Whether a film is saved", "A trivia question's correct answer", "Swipe to go back", "The size of the play button"]},
        {"kind": "short", "prompt": "What questions do you still have?"}
      ]
    },
    3: {
      template: "prompt",
      room: "Show your matrix and the cell your eyes proved wrong, then your app on the oldest device it supports: the newest feature that device will not show, and why the new look fits your people.",
      watch: "Watch for a second platform that only runs in a simulator, and for a look that is still the template's.",
      questions: [
        {"kind": "short", "prompt": "When your agent says something is fixed, what do you ask to see, and why is its word not enough?"},
        {"kind": "short", "prompt": "How do you know your last fix is real?"},
        {"kind": "short", "prompt": "What questions do you still have?"}
      ]
    },
    4: {
      template: "blank",
      room: "Show the screenshot that proved a fix, and what it would have looked like if the fix had failed. Then show your app on the other person's device beside the guess you wrote before they held it: what did they do first?",
      watch: "Watch for \"it works on mine\", and for anyone who has not handed it over yet: help them find the free way today.",
      questions: [
        {"kind": "short", "prompt": "What is the difference between a fix that is verified and a fix that is shipped?"},
        {"kind": "rank", "prompt": "Rank what the other person noticed first.", "choices": ["What it is for", "How it looks", "What it does first", "Something that broke", "How fast it is"]},
        {"kind": "words", "prompt": "In one word, how did it feel to hand it over?"},
        {"kind": "short", "prompt": "What is one thing about your app you can no longer see by using it yourself, and how will you find out about it?"},
        {"kind": "short", "prompt": "What questions do you still have?"}
      ]
    },
    5: {
      template: "questions",
      room: "Show the feature and your number once, and explain one part the agent wrote and how you know it works.",
      watch: "",
      questions: [
        {"kind": "short", "prompt": "What is enough about this version, for now, and for whom?"},
        {"kind": "short", "prompt": "What waits for the next version?"},
        {"kind": "short", "prompt": "What will your agent know at the start of your next app that it did not know in week 1, and where does that knowledge live?"},
        {"kind": "short", "prompt": "What questions do you still have?"}
      ]
    }
  };

  // The week a session belongs to: sessions are numbered from 1, and the
  // plan has five weeks (and a prep week for a session numbered 0).
  function weekOf(number) {
    if (number === 0) return 'prep';
    return WEEKS[number] ? number : null;
  }

  // A question in the bank's own shape, or null when it would not fit
  // (the same rules as the database's private.question_shape_ok).
  function bankQuestion(q) {
    if (!q || typeof q.prompt !== 'string') return null;
    var prompt = q.prompt.trim();
    if (!prompt || prompt.length > 500) return null;
    var k = q.kind, choices = q.choices || null, points = q.points == null ? null : q.points;
    var lineOk = function (max) { return function (c) { return typeof c === 'string' && c.trim().length >= 1 && c.trim().length <= max; }; };
    if (['choice', 'multi', 'rank'].indexOf(k) >= 0) {
      if (points != null || !Array.isArray(choices) || choices.length < 2 || choices.length > 8 || !choices.every(lineOk(120))) return null;
    } else if (k === 'short' || k === 'words') {
      if (choices || points != null) return null;
    } else if (k === 'scale') {
      if (!Number.isInteger(points) || points < 3 || points > 10) return null;
      if (choices && (!Array.isArray(choices) || choices.length !== 2 || !choices.every(lineOk(60)))) return null;
    } else return null;
    return { kind: k, prompt: prompt, choices: choices, points: points };
  }

  // The question scene's configuration for a bank question.
  function questionConfig(q) {
    var c = { prompt: q.prompt, kind: q.kind };
    if (q.choices) c.options = q.choices.slice();
    if (q.kind === 'scale') c.points = q.points;
    return c;
  }

  // One week's run of show from the plan. agendaParts: CohortLib.agenda
  // (session minutes), so it fits the cohort's own length; turn: the trio
  // steps (LiveLib.TURN), for a part that runs in groups. SL is ShowLib.
  // Each scene is { kind, title, minutes, body, config }. Try each app asks
  // each builder to show what the week's `room` names, with the week's watch
  // note as `note` (the leader's own, never a learner's); Your questions asks
  // the week's first question. The week's board (`template`) was the old
  // hour's own part, so the five-part hour has none: One move from the
  // method is the leader's talk, with the moment on a slide, and a leader
  // who wants the board adds an On the board part.
  function weekShow(week, agendaParts, turn, SL) {
    var plan = WEEKS[week];
    if (!plan || !SL) return null;
    var first = bankQuestion(plan.questions[0]);
    return SL.defaultShow(agendaParts, turn).map(function (s, i) {
      var key = (agendaParts[i] || {}).key;
      var scene = { kind: s.kind, title: s.title, minutes: s.minutes, body: s.body, config: Object.assign({}, s.config) };
      if (key === 'show') { if (plan.room) scene.config.prompt = plan.room; if (plan.watch) scene.note = plan.watch; }
      if (key === 'check' && first) scene.config = questionConfig(first);
      scene.config = SL.cleanConfig(scene.kind, scene.config);
      return scene;
    });
  }

  // The published file, read for one week: { weeks: [{ week, scenes,
  // questions }] } or { weeks: { "1": { scenes, questions } } }, or a
  // week given as a bare list of scenes. A week may also carry its scenes
  // for other session lengths, { lengths: { "60": [scenes] } }, and the
  // one matching the cohort's minutes is used, so an hour-long cohort is
  // never handed a 75-minute plan. Returns { scenes, questions } only
  // when every scene fits ShowLib.problem, or null so the defaults win.
  function fromPublished(data, week, SL, minutes) {
    if (!data || !SL) return null;
    var weeks = data.weeks || data, entry = null;
    if (Array.isArray(weeks)) {
      entry = weeks.filter(function (w) { return w && (String(w.week) === String(week) || String(w.number) === String(week) || (w.key != null && String(w.key) === String(week))); })[0] || null;
    } else if (weeks && typeof weeks === 'object') {
      entry = weeks[String(week)] || null;
    }
    if (!entry) return null;
    var sized = !Array.isArray(entry) && entry.lengths && minutes ? entry.lengths[String(minutes)] : null;
    var scenes = Array.isArray(sized) ? sized : Array.isArray(entry) ? entry : entry.scenes;
    if (!Array.isArray(scenes) || !scenes.length || scenes.length > 30) return null;
    var out = [];
    for (var i = 0; i < scenes.length; i++) {
      var s = scenes[i] || {};
      var scene = { kind: s.kind, title: typeof s.title === 'string' ? s.title.trim() : s.title, minutes: s.minutes, body: s.body || null, config: SL.cleanConfig(s.kind, s.config) };
      if (SL.problem(scene)) return null;
      if (typeof s.note === 'string' && s.note.trim()) scene.note = s.note.trim().slice(0, 2000);
      out.push(scene);
    }
    var questions = (Array.isArray(entry.questions) ? entry.questions : []).map(bankQuestion).filter(Boolean);
    return { scenes: out, questions: questions };
  }

  // What to seed for one week: the published plan if it fits, else the
  // defaults written here, else null (the five-part hour is then the
  // builder's own fallback).
  function plan(week, agendaParts, turn, SL, published, minutes) {
    var got = published ? fromPublished(published, week, SL, minutes) : null;
    if (got) return { from: 'published', scenes: got.scenes, questions: got.questions.length ? got.questions : defaultQuestions(week) };
    var scenes = weekShow(week, agendaParts, turn, SL);
    if (!scenes) return null;
    return { from: 'defaults', scenes: scenes, questions: defaultQuestions(week) };
  }

  function defaultQuestions(week) {
    return ((WEEKS[week] || {}).questions || []).map(bankQuestion).filter(Boolean);
  }

  // The questions not yet in the cohort's bank, compared by kind and
  // prompt (case and spacing aside), so making the sessions again never
  // adds a second copy.
  function newQuestions(wanted, bank) {
    var have = {};
    (bank || []).forEach(function (q) { have[q.kind + '|' + String(q.prompt || '').trim().toLowerCase()] = true; });
    var out = [];
    (wanted || []).forEach(function (q) {
      var key = q.kind + '|' + q.prompt.trim().toLowerCase();
      if (have[key]) return;
      have[key] = true;
      out.push(q);
    });
    return out;
  }

  // The button's words for a week.
  function startLabel(week) {
    if (week === 'prep') return 'Start from the course’s plan for the prep week';
    return 'Start from the course’s plan for week ' + week;
  }

  // A sentence for the page about what seeding did.
  function summary(done) {
    if (!done || (!done.weeks && !done.errors.length)) return '';
    var parts = [];
    if (done.weeks) parts.push((done.weeks === 1 ? 'One week has' : done.weeks + ' weeks have') + ' the course’s run of show, ready to change');
    if (done.questions) parts.push((done.questions === 1 ? 'one prepared question is' : done.questions + ' prepared questions are') + ' in your question bank');
    var out = parts.length ? parts.join(', and ') + '.' : '';
    if (done.errors.length) out += (out ? ' ' : '') + 'Not every week could be planned: ' + done.errors.join('; ') + '.';
    return out.charAt(0).toUpperCase() + out.slice(1);
  }

  var lib = {
    SOURCE: SOURCE, WEEKS: WEEKS, weekOf: weekOf, bankQuestion: bankQuestion, questionConfig: questionConfig,
    weekShow: weekShow, fromPublished: fromPublished, plan: plan, defaultQuestions: defaultQuestions,
    newQuestions: newQuestions, startLabel: startLabel, summary: summary
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.CurriculumLib = lib;
})(typeof globalThis !== 'undefined' ? globalThis : this);
