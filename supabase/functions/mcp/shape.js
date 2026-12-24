// How Human Shaped's MCP server answers a student's agent, decided without
// touching the database, so every answer is tested on its own
// (tools/test/mcp-shape.test.mjs). Answers are short plain text that a
// model reads well, and each one links back to Human Shaped page it came from.

export const SITE = 'https://humanshaped.org';
const RAW = 'https://raw.githubusercontent.com/bhwilkoff/UniversalAppTemplate/main/';
const BLOB = 'https://github.com/bhwilkoff/UniversalAppTemplate/blob/main/';

// The parts of the method an agent can read, by name.
export const METHOD = {
  setup: 'docs/path/setup.md',
  why: 'docs/path/00-why-we-build.md',
  'stage-01': 'docs/path/01-first-prototype.md',
  'stage-02': 'docs/path/02-shape-of-an-app.md',
  'stage-03': 'docs/path/03-going-native.md',
  'stage-04': 'docs/path/04-seeing-it-work.md',
  'stage-05': 'docs/path/05-shipping.md',
  'stage-06': 'docs/path/06-keeping-it-running.md',
  'stage-07': 'docs/path/07-raising-the-ceiling.md',
  'stage-08': 'docs/path/08-working-with-ai.md',
  talking: 'docs/path/talking-to-your-agent.md',
  principles: 'docs/human-shaped/PRINCIPLES.md',
  'review-skill': '.claude/skills/human-shaped-review/SKILL.md',
};
export function methodUrls(part) {
  const path = METHOD[part];
  return path ? { raw: RAW + path, github: BLOB + path } : null;
}
// Stage numbers ("00", "01") to method parts.
export function stagePart(n) { return n === '00' ? 'why' : 'stage-' + n; }

// Which cohort a question is about. With a slug, that one; without, the
// person's only cohort, or the one running now; otherwise ask.
export function chooseCohort(cohorts, slug) {
  if (slug) {
    const c = cohorts.find((x) => x.slug === slug);
    return c ? { cohort: c } : { text: `You are not in a cohort called "${slug}". ` + listText(cohorts) };
  }
  if (!cohorts.length) return { text: noCohorts() };
  if (cohorts.length === 1) return { cohort: cohorts[0] };
  const running = cohorts.filter((c) => c.status === 'running');
  if (running.length === 1) return { cohort: running[0] };
  return { text: 'You are in more than one cohort, so say which one. ' + listText(cohorts) };
}

// "Week 2", or "Session 2" in a cohort on its own schedule.
function sessionLabel(n, cohort) { return (cohort && cohort.schedule === 'custom' ? 'Session ' : 'Week ') + n; }
function inSentence(n, cohort) { return (cohort && cohort.schedule === 'custom' ? 'session ' : 'week ') + n; }

function noCohorts() {
  return `You are not in a cohort yet. Open cohorts are listed at ${SITE}/cohorts/, and joining happens on ${SITE}/account/. Working on your own, my_app reads your own app and your marks on the stages, and the review_my_own_work prompt reviews it the way the method does.`;
}
function listText(cohorts) {
  return cohorts.length ? 'Your cohorts: ' + cohorts.map((c) => `${c.slug} (${c.title})`).join(', ') + '.' : noCohorts();
}

export function cohortsText(cohorts) {
  if (!cohorts.length) return noCohorts();
  return cohorts.map((c) => [
    `${c.title} (slug: ${c.slug})`,
    `  Status: ${c.status}. You are ${c.role === 'teacher' ? 'its teacher' : 'a ' + c.role}.`,
    c.schedule === 'custom'
      ? (c.starts_on ? `  Sessions from ${c.starts_on}, each on its own date.` : '  Sessions on their own dates, to come.')
      : c.starts_on ? `  ${c.weeks} weeks from ${c.starts_on}.` : `  ${c.weeks} weeks; dates to come.`,
    `  Cohort page: ${SITE}/cohort/?c=${encodeURIComponent(c.slug)}`,
  ].join('\n')).join('\n\n');
}

// This week: the session that has most recently started (CohortLib.currentAndNext).
export function thisWeekText(cohort, t, stages, schedule) {
  const lines = [`${cohort.title}`];
  if (!t.current) {
    lines.push('No sessions are scheduled yet, so there is no week to describe. Your teacher sets them up.');
    return lines.join('\n');
  }
  const s = t.current;
  const label = sessionLabel(s.number, cohort), custom = cohort.schedule === 'custom';
  lines.push(`${label}${s.title && s.title !== label && s.title !== 'Week ' + s.number ? ': ' + s.title : ''}`);
  const span = custom ? 'session' : 'week';
  lines.push(s.scope ? `This ${span}'s challenge, in the teacher's words: ${s.scope}` : `The teacher has not written this ${span}'s challenge yet.`);
  if (stages.length) {
    lines.push('Stages this week: ' + stages.map((n) => `${n} (method part "${stagePart(n)}", ${SITE}/path/${n}/)`).join(', ') + '.');
  }
  lines.push((custom ? 'Sessions: ' : 'Weekly session: ') + schedule);
  lines.push(`Cohort page: ${SITE}/cohort/?c=${encodeURIComponent(cohort.slug)}`);
  return lines.join('\n');
}

export function nextSessionText(cohort, t, parts, when, broughtBack) {
  if (!t.next) return `${cohort.title}: there is no session still to come.`;
  const s = t.next;
  const lines = [
    `${cohort.title}, ${inSentence(s.number, cohort)}${t.live ? ' (happening now)' : ''}: ${when}`,
    s.meet_url ? `Join on Google Meet: ${s.meet_url}` : 'The Meet link is not posted yet.',
    `Session page: ${SITE}/session/?c=${encodeURIComponent(cohort.slug)}`,
    '',
    'Agenda:',
    ...parts.map((p) => `- Minute ${p.start}, ${p.minutes} min, ${p.name}: ${p.what}`),
    '',
  ];
  if (broughtBack.length) {
    lines.push('What you have shared since the last session:');
    broughtBack.forEach((x) => lines.push(`- ${x.kind}${x.note ? ': ' + x.note : ''}${x.url ? ' (' + x.url + ')' : ''}`));
  } else {
    lines.push('You have not shared anything since the last session. Sharing happens on the cohort page, in your own words.');
  }
  return lines.join('\n');
}

// Partners' logins, apps, and repositories; never an email.
export function groupText(cohort, group, partners) {
  if (!group) return `${cohort.title}: you are not in a group yet. Your teacher arranges groups.`;
  const lines = [`${cohort.title}, your group: ${group.name}`];
  if (group.expectations) lines.push(`What it is for: ${group.expectations}`);
  if (!partners.length) lines.push('No one else is in it yet.');
  partners.forEach((p) => {
    const bits = [`@${p.login}`];
    if (p.app_name) bits.push(`building ${p.app_name}`);
    if (p.app_repo) bits.push(`https://github.com/${p.app_repo}`);
    if (p.app_url) bits.push(p.app_url);
    lines.push('- ' + bits.join(', '));
  });
  return lines.join('\n');
}

// Their own work, with feedback marked by who gave it, and any follow-up
// notes their teachers sent them (migration 20261003130000).
export function workText(cohort, mine, shares, teacherIds, myId, notes) {
  const lines = [`${cohort.title}, your work`];
  if (mine) {
    lines.push(`App: ${mine.app_name || '(no name yet)'}`);
    if (mine.app_repo) lines.push(`Repository: https://github.com/${mine.app_repo}`);
    if (mine.app_url) lines.push(`Live at: ${mine.app_url}`);
  }
  if (notes && notes.length) {
    lines.push('', 'Notes from your teacher, to you alone:');
    [...notes].sort((a, b) => b.created_at.localeCompare(a.created_at))
      .forEach((n) => lines.push(`- ${n.created_at.slice(0, 10)}: ${n.body}`));
  }
  if (!shares.length) {
    lines.push('You have not shared anything with the cohort yet.');
    return lines.join('\n');
  }
  lines.push('', 'What you have shared, newest first:');
  [...shares].sort((a, b) => b.created_at.localeCompare(a.created_at)).forEach((s) => {
    lines.push(`- ${s.created_at.slice(0, 10)}, ${s.kind}${s.note ? ': ' + s.note : ''}${s.url ? ' (' + s.url + ')' : ''}`);
    (s.feedback || []).forEach((f) => {
      const who = f.author_id === myId ? 'you' : teacherIds.includes(f.author_id) ? 'your teacher' : 'a classmate';
      lines.push(`    Feedback from ${who}: ${f.body}`);
    });
  });
  return lines.join('\n');
}

// A person working on their own, outside any cohort (G2): their own app
// from builder_apps, whether it shows on Human Shaped (and why not, if it was
// kept off), and which stages they have reached, from their own marks
// (stage_marks: ready, not yet, and notes of what they would bring back).
// Nothing here compares them with anyone.
export function ownAppText(app, hide, marks) {
  const lines = ['Working on your own, outside any cohort'];
  if (app) {
    lines.push(`App: ${app.app_name || '(no name yet)'}`);
    lines.push(`Repository: https://github.com/${app.app_repo}`);
    if (app.app_url) lines.push(`Live at: ${app.app_url}`);
    if (hide) lines.push(`On Human Shaped: kept off the apps page by the people who approve teachers${hide.reason ? ', because: ' + hide.reason : ''}. Your own switch is unchanged.`);
    else if (app.public) lines.push(`On Human Shaped: shown, at ${SITE}/apps/app/?r=${app.app_repo}`);
    else lines.push('On Human Shaped: private to you. Only you can choose to show it.');
  } else {
    lines.push(`No app of your own on Human Shaped yet. You can add one, private until you choose to show it, at ${SITE}/apps/mine/.`);
  }
  const label = (stage) => (stage === 'setup' ? 'Setup' : 'Stage ' + stage);
  const part = (stage) => (stage === 'setup' ? 'setup' : stagePart(stage));
  const ready = (marks || []).filter((m) => m.item === 'ready');
  const notes = (marks || []).filter((m) => m.item === 'note');
  if (ready.length) {
    lines.push('', 'Your own marks on the stages (private to you):');
    [...ready].sort((a, b) => a.stage.localeCompare(b.stage)).forEach((m) =>
      lines.push(`- ${label(m.stage)}: ${m.state === 'ready' ? 'ready to move on' : 'not yet'} (method part "${part(m.stage)}")`));
  }
  if (notes.length) {
    lines.push('', 'What you noted you would show:');
    [...notes].sort((a, b) => a.stage.localeCompare(b.stage)).forEach((m) => lines.push(`- ${label(m.stage)}: ${m.note}`));
  }
  lines.push('', `Without a cohort there is no teacher here, so an agent asks the method's questions (method part "review-skill") and says plainly that its feedback is an AI's. Open cohorts are at ${SITE}/cohorts/.`);
  return lines.join('\n');
}

// The review a person working on their own asks for (H3): the same
// questions the human-shaped review asks a cohort's student, built on
// their own app and their own marks on the stages instead of a cohort's
// week, since there is no week, no teacher, and no classmates to share
// it with. It is labeled as AI and kept by the person who asked.
export function ownReviewPrompt(stage) {
  const part = stage ? (stage === 'setup' ? 'setup' : stagePart(stage)) : null;
  return [
    `Please give me a human-shaped review of the app I am building on my own${part ? `, at the method part "${part}"` : ''}.`,
    `First call my_app to see my app and my own marks on the stages. If it has no app yet, ask me which repository to read, and tell me I can keep it on Human Shaped at ${SITE}/apps/mine/ if I want to. Then call method with part "review-skill" and follow that skill exactly${part ? `, and call method with part "${part}" for what that stage asks` : ', choosing the stage from my marks (the first one I have not marked ready)'}, reading my repository for evidence.`,
    'Open the review with a line that says it is AI feedback, naming yourself, your model, and today\'s date. Give no scores or grades, and do not compare me with anyone. Say plainly what you could not see. Ask the questions the method asks rather than answering them for me.',
    `Write the review to a file in my repository and stop there. Do not share it anywhere. Without a cohort there is no teacher reading this, so if I want people to see the work, I can show the app on Human Shaped or bring it to an event (${SITE}/events/).`,
  ].join('\n\n');
}

// The question bank's kinds (R4, migration 20261004080000; dot,
// migration 20261203040000; mark, migration 20261203050000; sort,
// migration 20261204060000; weigh, migration 20261226050000;
// spend, migration 20261226060000; tie, migration 20261226070000), in words for the agent. A question asked
// before there were kinds has choices (choose one) or none (their own words).
function kindOf(k) {
  return ['choice', 'multi', 'short', 'scale', 'words', 'rank', 'dot', 'mark', 'sort', 'weigh', 'spend', 'tie'].includes(k.kind) ? k.kind : (k.choices ? 'choice' : 'short');
}
// A sort keeps its piles first in its choices, and points says how many.
function sortParts(k) {
  const n = Number(k.points), all = k.choices || [];
  return Number.isInteger(n) && n >= 2 && all.length >= n + 2 ? { piles: all.slice(0, n), cards: all.slice(n) } : { piles: [], cards: [] };
}
// Weigh it up keeps its two sides first, then the reasons.
function weighParts(k) { const all = k.choices || []; return { sides: all.slice(0, 2), reasons: all.slice(2) }; }
const HEFT = ['', 'light', 'medium', 'heavy'];
function checkHow(k) {
  const kind = kindOf(k);
  const list = (k.choices || []).map((c, i) => `${i + 1}. ${c}`).join('; ');
  if (kind === 'choice') return ` Choices: ${list}.`;
  if (kind === 'multi') return ` Choose any that fit: ${list}.`;
  if (kind === 'rank') return ` Put these in order, first to last: ${list}.`;
  if (kind === 'scale') return ` A scale from 1 to ${k.points}${k.choices ? `, where 1 is "${k.choices[0]}" and ${k.points} is "${k.choices[1]}"` : ''}.`;
  if (kind === 'words') return ' (answered in a word or a few, shown together with no names if the teacher chooses)';
  if (kind === 'dot') return ` (answered by putting ${k.points > 1 ? `up to ${k.points} dots` : 'a dot'} on the part's slide or picture, shown together with no names if the teacher chooses)`;
  if (kind === 'mark') return ` (answered by drawing ${k.points > 1 ? `up to ${k.points} marks` : 'a mark'} on the part's slide or picture, shown together with no names if the teacher chooses)`;
  if (kind === 'sort') { const s = sortParts(k); return ` Sort each card into a pile. Piles: ${s.piles.join('; ')}. Cards: ${s.cards.join('; ')}.`; }
  if (kind === 'tie') return ` Tie together the ideas that belong with each other, two at a time, up to twelve ties. Ideas: ${(k.choices || []).join('; ')}.`;
  if (kind === 'spend') return ` Each person has ${k.points} stones and puts all of them on the choices, as many on each as they like. Choices: ${(k.choices || []).join('; ')}.`;
  if (kind === 'weigh') { const w = weighParts(k); return ` Put each reason on a side, light, medium, or heavy, and leave off any that do not matter. Sides: ${w.sides.join('; ')}. Reasons: ${w.reasons.join('; ')}.`; }
  return ' (answered in their own words)';
}
function answerSaid(k, a) {
  const kind = kindOf(k), ch = k.choices || [];
  if (kind === 'choice') return ch[a.choice - 1] || null;
  if (kind === 'scale') return a.choice ? `${a.choice} of ${k.points}` : null;
  if (kind === 'dot') { const n = Array.isArray(a.value) ? a.value.length : 0; return n ? (n === 1 ? 'a dot placed' : `${n} dots placed`) : null; }
  if (kind === 'mark') { const n = Array.isArray(a.value) ? a.value.length : 0; return n ? (n === 1 ? 'a mark drawn' : `${n} marks drawn`) : null; }
  if (kind === 'sort') {
    const s = sortParts(k), v = Array.isArray(a.value) ? a.value : [];
    const said = s.piles.map((p, i) => { const in_ = s.cards.filter((c, j) => v[j] === i + 1); return in_.length ? `${p}: ${in_.join(', ')}` : null; }).filter(Boolean);
    return said.length ? said.join('; ') : null;
  }
  if (kind === 'tie') {
    const made = (Array.isArray(a.value) ? a.value : []).map((t) => (ch[t[0] - 1] && ch[t[1] - 1] ? `${ch[t[0] - 1]} and ${ch[t[1] - 1]}` : null)).filter(Boolean);
    return made.length ? made.join('; ') : null;
  }
  if (kind === 'spend') {
    const v = Array.isArray(a.value) ? a.value : [], put = (k.choices || []).map((c, i) => (v[i] ? `${c}: ${v[i]} ${v[i] === 1 ? 'stone' : 'stones'}` : null)).filter(Boolean);
    return put.length ? put.join('; ') : null;
  }
  if (kind === 'weigh') {
    const w = weighParts(k), v = Array.isArray(a.value) ? a.value : [];
    const said = w.sides.map((s, i) => { const on = w.reasons.map((r, j) => [r, i ? v[j] : -v[j]]).filter((x) => x[1] > 0); return on.length ? `${s}: ${on.map((x) => `${x[0]} (${HEFT[x[1]]})`).join(', ')}` : null; }).filter(Boolean);
    return said.length ? said.join('; ') : null;
  }
  if (kind === 'multi' || kind === 'rank') {
    const names = (Array.isArray(a.value) ? a.value : []).map((i) => ch[i - 1]).filter(Boolean);
    return names.length ? names.join(kind === 'rank' ? ', then ' : '; ') : null;
  }
  return a.body || null;
}
// The results with no names: check_results (an object), or check_tally's
// rows from before R4 (an array).
function resultsLine(k, t) {
  if (!t) return null;
  const kind = kindOf(k), ch = k.choices || [];
  if (Array.isArray(t)) {
    if (!k.choices) return null;
    const by = Object.fromEntries(t.map((r) => [r.choice, Number(r.answers)]));
    return '  Count so far, with no names: ' + ch.map((c, i) => `${c} ${by[i + 1] || 0}`).join(', ') + '.';
  }
  if ((kind === 'choice' || kind === 'multi') && t.counts) return '  Count so far, with no names: ' + ch.map((c, i) => `${c} ${t.counts[i] || 0}`).join(', ') + '.';
  if (kind === 'scale' && t.counts) return '  Count so far, with no names: ' + t.counts.map((n, i) => `${i + 1}: ${n}`).join(', ') + '.';
  if (kind === 'rank' && t.places) return '  Average place so far, with no names (1 is first): ' + ch.map((c, i) => `${c} ${t.places[i] ?? 'none yet'}`).join(', ') + '.';
  if (kind === 'dot' && t.dots) return `  ${t.dots.length} dots placed so far, with no names.`;
  if (kind === 'mark' && t.marks) return `  ${t.marks.length} marks drawn so far, with no names.`;
  if (kind === 'sort' && t.piles) { const s = sortParts(k); return '  How many put each card in each pile so far, with no names: ' + s.cards.map((c, i) => `${c} (${s.piles.map((p, j) => `${p} ${(t.piles[i] || [])[j] || 0}`).join(', ')})`).join('; ') + '.'; }
  if (kind === 'tie' && t.ties) return t.ties.length ? '  How many tied each two ideas so far, with no names: ' + t.ties.map((x) => `${ch[x[0] - 1]} and ${ch[x[1] - 1]} (${x[2]})`).join('; ') + '.' : '  No ties yet.';
  if (kind === 'spend' && t.stones) return '  Stones on each choice so far, with no names: ' + (k.choices || []).map((c, i) => { const x = t.stones[i] || [0, 0]; return `${c} (${x[1]} from ${x[0]} ${x[0] === 1 ? 'person' : 'people'})`; }).join('; ') + '.';
  if (kind === 'weigh' && t.weights) { const w = weighParts(k); return '  How many put each reason on each side so far, with no names: ' + w.reasons.map((r, i) => { const x = t.weights[i] || [0, 0, 0, 0]; return `${r} (${w.sides[0]} ${x[0]}, ${w.sides[1]} ${x[2]})`; }).join('; ') + '.'; }
  if (kind === 'words' && t.words) return t.words.length ? '  Words so far, with no names: ' + t.words.map((w) => `${w.word} (${w.count})`).join(', ') + '.' : '  No words yet.';
  return null;
}

// What is happening in the live session right now: the "show your work"
// queue and the teacher's open questions (migration 20261003080000). The
// agent reads it so it knows what the person is in the middle of; adding
// to the queue and answering stay the person's own acts, on the page.
// Queue items arrive with a `label` (LiveLib.itemLabel) and a `login`.
// The run of show now (R14): the scene everyone follows, how far into its
// minutes it is, and what the main stage shows instead of it, if anything.
// show: { scene: { title, kind, minutes } | null, startedAt, stage, now }.
const SCENE_KIND = { talk: 'a talk', presenter: 'someone presenting', question: 'a question', design: 'a design stage on the shared board', rooms: 'rehearsal rooms', break: 'a break', reflection: 'a reflection' };
const STAGE_SHOWS = { welcome: 'the welcome', answers: 'a question\'s answers', presenter: 'someone\'s work', blank: 'nothing (the teacher cleared it)', path: 'which stage everyone said they are on, as counts', rooms: 'every rehearsal room' };
export function showLine(show) {
  if (!show || !show.scene) return null;
  const sc = show.scene;
  let line = `The run of show is on "${sc.title}" (${SCENE_KIND[sc.kind] || 'a scene'}`;
  const started = show.startedAt ? Date.parse(show.startedAt) : NaN;
  if (isFinite(started) && sc.minutes) {
    const m = Math.max(0, Math.floor(((show.now || Date.now()) - started) / 60000));
    line += `, minute ${Math.min(m + 1, 999)} of ${sc.minutes}`;
  }
  line += ').';
  if (show.stage && STAGE_SHOWS[show.stage]) line += ` The main stage shows ${STAGE_SHOWS[show.stage]}.`;
  return line;
}

export function thisSessionText(cohort, session, live, queue, checks, myAnswers, tallies, myId, show) {
  if (!session) return `${cohort.title}: no sessions are scheduled yet, so there is nothing happening live.`;
  const lines = [
    `${cohort.title}, ${inSentence(session.number, cohort)}${live ? ' (happening now)' : ' (the next session; it is not live yet)'}`,
    `Session page: ${SITE}/session/?c=${encodeURIComponent(cohort.slug)}`,
    '',
  ];
  const sl = showLine(show);
  if (sl) lines.splice(2, 0, sl);
  const waiting = queue.filter((q) => q.state !== 'shown').sort((x, y) => x.created_at.localeCompare(y.created_at));
  const shown = queue.filter((q) => q.state === 'shown');
  // Only the person's own items are described. Classmates' items are
  // counted, never listed, because the consent page promises an agent
  // never reads what classmates shared outside the person's group.
  if (!waiting.length) {
    lines.push(shown.length ? `Show your work: everything in the queue has been shown (${shown.length}).` : 'Show your work: nothing is in the queue yet.');
  } else {
    lines.push(`Show your work: ${waiting.length} waiting to be shown${shown.length ? `, ${shown.length} already shown` : ''}.`);
    const mine = waiting.map((q, i) => ({ q, place: i + 1 })).filter((x) => x.q.user_id === myId);
    if (!mine.length) lines.push('You have nothing in the queue.');
    mine.forEach(({ q, place }) => lines.push(`- Yours, number ${place} in line: ${q.label} (${q.url})${q.note ? `. Your note: "${q.note}"` : ''}`));
  }
  shown.filter((q) => q.user_id === myId).forEach((q) => lines.push(`- Yours, already shown: ${q.label}`));
  lines.push('');
  const open = checks.filter((k) => k.state === 'open');
  if (!open.length) {
    lines.push('Checks for understanding: no question is open right now.');
  } else {
    lines.push('Checks for understanding, open now:');
    open.forEach((k) => {
      lines.push(`- "${k.prompt}"${checkHow(k)}`);
      const mine = myAnswers.find((x) => x.check_id === k.id);
      const said = mine ? answerSaid(k, mine) : null;
      lines.push(said ? `  You answered: ${said}` : '  You have not answered yet.');
      const r = resultsLine(k, tallies[k.id]);
      if (r) lines.push(r);
    });
    lines.push('', 'A check for understanding is how the teacher sees what is landing, so it only helps if the answer is the person\'s own. Do not write or suggest an answer; if they ask, help them think it through with questions instead. Answering happens on the session page.');
  }
  lines.push('', 'This view is read-only. Adding to the queue happens on the session page, by the person.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------
// For teachers (research/notes/meet-classroom-design.md, C6): the
// teacher's own agent reads the cohort they teach, so it can help them
// look closely at a student's work during or after class. Every answer
// is read-only, and every one ends by saying whose words reach a
// student: the teacher's, never the agent's.
// ---------------------------------------------------------------------

export const TEACHER_ASIDE = 'This is read-only, and for the teacher alone. Anything you make of it is the teacher\'s to give or not: Human Shaped never sends what an agent wrote, and a follow-up is written and sent by the teacher on ' + SITE + '/teach/. If you help the teacher think about someone\'s work, say that it comes from an AI, ask the method\'s questions rather than grading, and do not post anywhere.';

// Which cohort a teacher's question is about, among the cohorts they
// teach. Anyone who does not teach it gets a plain refusal, so a
// student's agent never reads classmates' work through these tools.
export function teacherCohort(cohorts, slug) {
  const teaching = cohorts.filter((c) => c.role === 'teacher');
  if (slug) {
    const c = cohorts.find((x) => x.slug === slug);
    if (!c) return { text: `You do not teach a cohort called "${slug}".` + (teaching.length ? ' ' + teachingList(teaching) : '') };
    if (c.role !== 'teacher') return { text: notATeacher(c) };
    return { cohort: c };
  }
  if (!teaching.length) {
    return { text: cohorts.length ? notATeacher(cohorts[0]) : 'This tool is for the people who teach a Human Shaped cohort, and you do not teach one. Your own cohorts are in my_cohorts.' };
  }
  if (teaching.length === 1) return { cohort: teaching[0] };
  const running = teaching.filter((c) => c.status === 'running');
  if (running.length === 1) return { cohort: running[0] };
  return { text: 'You teach more than one cohort, so say which one. ' + teachingList(teaching) };
}
function notATeacher(c) {
  return `This tool is for the teachers of a cohort, and you are not one of ${c.title}'s teachers, so it has nothing to show you. Your own work is in my_work, and your group is in my_group.`;
}
function teachingList(cohorts) {
  return 'The cohorts you teach: ' + cohorts.map((c) => `${c.slug} (${c.title})`).join(', ') + '.';
}

function personName(p) { return (p.profiles && (p.profiles.display_name || p.profiles.github_login)) || 'Someone'; }
function loginOf(p) { return p.profiles && p.profiles.github_login ? ` (@${p.profiles.github_login})` : ''; }
function day(iso) { return String(iso || '').slice(0, 10); }

// Everyone in the cohort with their app, repository, and live link, and
// the groups. Never an email.
export function rosterText(cohort, people, groups) {
  const here = people.filter((p) => p.status !== 'left')
    .sort((a, b) => personName(a).toLowerCase().localeCompare(personName(b).toLowerCase()));
  const lines = [`${cohort.title}, the people in it (${here.length})`];
  if (!here.length) lines.push('No one has joined yet.');
  here.forEach((p) => {
    const bits = [`${personName(p)}${loginOf(p)}, ${p.role}`];
    if (p.app_name) bits.push(`building ${p.app_name}`);
    bits.push(p.app_repo ? `https://github.com/${p.app_repo}` : 'no repository given yet');
    if (p.app_url) bits.push(`live at ${p.app_url}`);
    if (p.app_public) bits.push('they have said it is ready to show');
    lines.push('- ' + bits.join(', '));
  });
  if (groups && groups.length) {
    const names = Object.fromEntries(here.map((p) => [p.user_id, personName(p)]));
    lines.push('', 'Groups:');
    groups.forEach((g) => {
      const members = (g.group_members || []).map((m) => names[m.user_id]).filter(Boolean);
      lines.push(`- ${g.name}: ${members.length ? members.join(', ') : 'no one yet'}${g.expectations ? `. For: ${g.expectations}` : ''}`);
    });
  }
  lines.push('', `Teacher page: ${SITE}/teach/`,
    'Each public repository can be read on GitHub itself, and GitHub\'s own MCP server, connected read-only, is the way to read the code closely.',
    '', TEACHER_ASIDE);
  return lines.join('\n');
}

// One student's work in the cohort: what they shared (with their
// question, their own mark, and the feedback on it), their answers to
// checks, what they queued to show, the feedback they gave classmates,
// and the notes their teachers sent them. names maps a person's id to
// their name, teacherIds lists the cohort's teachers, and meId is the
// teacher asking.
export function studentWorkText(cohort, person, work, names, teacherIds, meId) {
  const who = (id) => (id === meId ? 'you' : names[id] || 'someone');
  const role = (id) => (id === person.user_id ? 'themselves' : teacherIds.includes(id) ? 'a teacher' : 'a classmate');
  const lines = [`${personName(person)}${loginOf(person)} in ${cohort.title}`];
  if (person.app_name) lines.push(`App: ${person.app_name}`);
  lines.push(person.app_repo ? `Repository: https://github.com/${person.app_repo}` : 'No repository given yet.');
  if (person.app_url) lines.push(`Live at: ${person.app_url}`);

  const shares = [...(work.shares || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  lines.push('', shares.length ? 'What they shared, newest first:' : 'They have not shared anything with the cohort yet.');
  shares.forEach((s) => {
    lines.push(`- ${day(s.created_at)}, ${s.kind}${s.note ? ': ' + s.note : ''}${s.url ? ' (' + s.url + ')' : ''}`);
    if (s.want_to_know) lines.push(`    Their question: ${s.want_to_know}`);
    if (s.readiness === 'ready') lines.push('    Their own mark: ready to move on.');
    if (s.readiness === 'not-yet') lines.push(`    Their own mark: not yet${s.missing ? ', because ' + s.missing : ''}.`);
    const seen = (work.confirmations || []).filter((c) => c.share_id === s.id).map((c) => who(c.user_id));
    if (seen.length) lines.push(`    Seen working on a device by ${seen.join(', ')}.`);
    (s.feedback || []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at))
      .forEach((f) => lines.push(`    Feedback from ${who(f.author_id)} (${role(f.author_id)}): ${f.body}`));
  });

  const answers = work.answers || [];
  lines.push('', answers.length
    ? 'Their answers to checks for understanding (only they and the cohort\'s teachers see these):'
    : 'They have not answered a check for understanding.');
  answers.forEach((x) => lines.push(`- ${x.week ? sessionLabel(x.week, cohort) + ', ' : ''}"${x.prompt}": ${x.text || '(no answer)'}`));
  const queue = work.queue || [];
  if (queue.length) {
    lines.push('', 'What they asked to show in a session:');
    queue.forEach((q) => lines.push(`- ${q.week ? sessionLabel(q.week, cohort) + ', ' : ''}${q.label} (${q.url})${q.note ? `, "${q.note}"` : ''}, ${q.state === 'shown' ? 'shown' : 'not shown'}`));
  }
  const given = work.given || [];
  if (given.length) {
    lines.push('', 'Feedback they gave classmates:');
    given.forEach((g) => lines.push(`- ${day(g.created_at)}, to ${who(g.to)}: ${g.body}`));
  }
  const notes = work.notes || [];
  if (notes.length) {
    lines.push('', 'Notes the cohort\'s teachers sent them:');
    notes.forEach((n) => lines.push(`- ${day(n.created_at)}, from ${who(n.author_id)}: ${n.body}`));
  }
  lines.push('', 'Their code and commits are on GitHub, which is the place to read them.', '', TEACHER_ASIDE);
  return lines.join('\n');
}

// The session as it stands: which part it is by the clock, the queue
// with names, the open checks with each answer by name, and the commits
// pushed to the cohort's repositories since it began (FollowupLib).
export function classNowText(cohort, now) {
  const s = now.session;
  if (!s) return `${cohort.title}: no sessions are scheduled yet, so there is no class to describe.`;
  const lines = [
    `${cohort.title}, ${inSentence(s.number, cohort)}${now.live ? ' (happening now)' : now.started ? ' (the most recent session, which is over)' : ' (it has not begun yet)'}`,
    `Session page: ${SITE}/session/?c=${encodeURIComponent(cohort.slug)}`,
  ];
  const sl = showLine(now.show);
  if (sl) lines.push(sl);
  else if (now.live && now.part) lines.push(`By the clock, the part now is "${now.part.name}" (minute ${now.part.start}, for ${now.part.minutes} minutes), though a teacher who started a part's timer on the session page may be somewhere else.`);
  lines.push('');
  const queue = now.queue || [];
  const waiting = queue.filter((q) => q.state !== 'shown').sort((x, y) => x.created_at.localeCompare(y.created_at));
  const shown = queue.filter((q) => q.state === 'shown');
  if (!queue.length) lines.push('Show your work: nothing is in the queue.');
  else {
    lines.push(`Show your work: ${waiting.length} waiting, ${shown.length} shown.`);
    waiting.forEach((q, i) => lines.push(`${i + 1}. ${q.name}: ${q.label} (${q.url})${q.note ? `, "${q.note}"` : ''}`));
    shown.forEach((q) => lines.push(`- Shown: ${q.name}, ${q.label}`));
  }
  lines.push('');
  const open = (now.checks || []).filter((k) => k.state === 'open');
  if (!open.length) lines.push('Checks for understanding: no question is open.');
  open.forEach((k) => {
    lines.push(`Open check: "${k.prompt}"${kindOf(k) === 'short' ? '' : checkHow(k)} ${k.answers.length} answered.`);
    k.answers.forEach((x) => lines.push(`- ${x.name}: ${x.text}`));
  });
  lines.push('');
  const commits = now.commits || [];
  if (!now.started) lines.push('Commits: the session has not begun, so nothing has been pushed during it yet.');
  else if (!commits.length) lines.push('Commits pushed to the cohort\'s repositories since the session began: none yet.');
  else {
    lines.push(`Commits pushed to the cohort's repositories since the session began, newest first (${commits.length}):`);
    commits.forEach((c) => lines.push(`- ${c.date.slice(11, 16)} UTC, ${c.name || c.repo} in ${c.repo}: ${c.line}${c.agent ? ` (with ${c.agent})` : ''}${c.url ? ' ' + c.url : ''}`));
  }
  if (now.unread) lines.push(now.unread);
  lines.push('', TEACHER_ASIDE);
  return lines.join('\n');
}
