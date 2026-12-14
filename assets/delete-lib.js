// What a leader reads before deleting something they lead (Ben, December 14,
// 2026: "there are still A LOT of 'delete me' components throughout my
// account with almost no way to actually delete them through the interface.
// Can you allow for that so that I can clean up my account?"). Pure words and
// ordering from the counts the database returns (migration
// 20261215010000, deletion_preview and things_i_can_delete); nothing here
// reaches the network. Tested in tools/test/delete-lib.test.mjs.
(function (root) {
  var KINDS = ['cohort', 'session', 'survey', 'poll', 'exchange'];
  var NOUN = { cohort: 'cohort', session: 'session', survey: 'survey', poll: 'poll', exchange: 'exchange' };
  var RPC = {
    cohort: { fn: 'delete_cohort', arg: 'c' }, session: { fn: 'delete_session', arg: 's' },
    survey: { fn: 'delete_survey', arg: 's' }, poll: { fn: 'delete_time_poll', arg: 'p' },
    exchange: { fn: 'delete_exchange', arg: 'e' }
  };
  var SECTIONS = { cohort: 'Cohorts', session: 'Sessions', survey: 'Surveys', poll: 'Polls', exchange: 'Exchanges' };

  function marked(title) { return /\(delete me\)/i.test(String(title || '')); }
  function num(n) { return Number(n) || 0; }
  function plural(n, one, many) { n = num(n); return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function list(parts) {
    parts = parts.filter(Boolean);
    if (parts.length < 2) return parts.join('');
    if (parts.length === 2) return parts[0] + ' and ' + parts[1];
    return parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1];
  }

  // The parts of what goes, in the order a leader thinks of them, from one
  // thing's counts.
  function goes(kind, c) {
    c = c || {};
    var out = [];
    if (kind === 'cohort') {
      if (c.sessions) out.push(plural(c.sessions, 'session'));
      if (c.members) out.push(plural(c.members, 'member'));
      if (c.guests) out.push(plural(c.guests, 'call guest'));
      if (c.answers) out.push(plural(c.answers, 'answer'));
      if (c.shares) out.push(plural(c.shares, 'share'));
      if (c.surveys) out.push(plural(c.surveys, 'survey') + (c.survey_answers ? ' with ' + plural(c.survey_answers, 'answer') : ''));
      if (c.exchanges) out.push(plural(c.exchanges, 'exchange') + (c.videos ? ' with ' + plural(c.videos, 'video') : ''));
      if (c.boards) out.push(plural(c.boards, 'board'));
    } else if (kind === 'session') {
      if (c.parts) out.push(plural(c.parts, 'part'));
      if (c.answers) out.push(plural(c.answers, 'answer'));
      if (c.talk) out.push(plural(c.talk, 'recorded turn'));
      if (c.boards) out.push(plural(c.boards, 'board'));
    } else if (kind === 'survey') {
      out.push(c.answers ? plural(c.answers, 'answer') : 'no answers');
    } else if (kind === 'poll') {
      out.push(c.answers ? plural(c.answers, 'answer') : 'no answers');
    } else if (kind === 'exchange') {
      out.push(c.videos ? plural(c.videos, 'video') + ' from ' + plural(c.people, 'person', 'people') : 'no videos');
    }
    return out;
  }

  // The words of the confirm for one thing: what goes, whose work, and that
  // it cannot be undone. Only what is true of this thing is said.
  // o.archived: the cohort's GitHub repository will be archived, not deleted.
  function confirmFor(kind, title, counts, o) {
    o = o || {};
    var c = counts || {};
    var parts = goes(kind, c);
    var s = [];
    if (kind === 'cohort' && c.people) s.push('Includes the work of ' + plural(c.people, 'person', 'people') + '.');
    if (kind === 'session' && c.people) s.push('Includes the work of ' + plural(c.people, 'person', 'people') + '.');
    if (kind === 'survey' && c.sent && c.answers) s.push('Includes the answers of ' + plural(c.answers, 'person', 'people') + '.');
    if (parts.length) s.push((kind === 'cohort' || kind === 'session' ? 'This also deletes ' : 'It holds ') + list(parts) + '.');
    else s.push('It holds nothing else.');
    if (kind === 'cohort' && c.polls_kept) s.push(plural(c.polls_kept, 'poll') + ' made for it stays.');
    if (kind === 'session' && c.shares_kept) s.push(plural(c.shares_kept, 'share') + ' stays in the cohort.');
    if (kind === 'cohort' && o.archived) s.push('Its repository on GitHub is archived, not deleted.');
    if (kind === 'cohort' || kind === 'exchange') s.push(kind === 'cohort' ? 'Recordings stay in your Drive.' : 'Each video stays in its maker’s Google Drive.');
    s.push('It cannot be undone.');
    return {
      title: 'Delete ' + (title || 'this ' + NOUN[kind]) + '?',
      body: s.join(' '),
      action: 'Delete ' + NOUN[kind]
    };
  }

  // A row's facts in the list: status, then the things it holds.
  function factsLine(item) {
    var c = item.facts || {};
    var bits = [];
    if (item.kind === 'cohort') {
      if (item.status) bits.push(item.status);
      if (c.members) bits.push(plural(c.members, 'member'));
      if (c.sessions) bits.push(plural(c.sessions, 'session'));
      if (c.surveys) bits.push(plural(c.surveys, 'survey'));
    } else {
      if (item.cohort_title) bits.push(item.cohort_title);
      if (item.status) bits.push(item.status);
      if (c.answers) bits.push(plural(c.answers, 'answer'));
      if (item.kind === 'exchange' && c.videos) bits.push(plural(c.videos, 'video'));
    }
    return bits.join(' · ');
  }

  // Marked "(delete me)" first, then the newest.
  function order(items) {
    return items.slice().sort(function (a, b) {
      var ma = marked(a.title), mb = marked(b.title);
      if (ma !== mb) return ma ? -1 : 1;
      var ta = Date.parse(a.at) || 0, tb = Date.parse(b.at) || 0;
      if (ta !== tb) return tb - ta;
      return String(a.title).localeCompare(String(b.title));
    });
  }

  // The things in a kind, in order, for a section of the page.
  function sections(items) {
    return KINDS.map(function (k) {
      return { kind: k, heading: SECTIONS[k], items: order(items.filter(function (i) { return i.kind === k; })) };
    }).filter(function (s) { return s.items.length; });
  }

  // Everything the selected cohorts already take with them is not deleted
  // again: its sessions, surveys, and exchanges. A poll stays, detached.
  function dedupe(selected) {
    var gone = {};
    selected.forEach(function (i) { if (i.kind === 'cohort') gone[i.id] = true; });
    return selected.filter(function (i) { return !(i.kind !== 'cohort' && i.kind !== 'poll' && gone[i.cohort_id]); });
  }

  // What a row inside a selected cohort is told: it goes with the cohort.
  function covered(item, selected) {
    if (item.kind === 'cohort' || item.kind === 'poll') return false;
    return selected.some(function (s) { return s.kind === 'cohort' && s.id === item.cohort_id; });
  }

  function marks(items) { return items.filter(function (i) { return marked(i.title); }); }

  // The one confirm for a selection: totals by kind and the answers in them,
  // with a person counted by the thing that holds them, never twice.
  function totalsFor(selected) {
    var t = { cohort: 0, session: 0, member: 0, survey: 0, poll: 0, exchange: 0, answers: 0, videos: 0, picked: 0 };
    dedupe(selected).forEach(function (i) {
      var c = i.facts || {};
      t.picked += 1;
      if (i.kind === 'cohort') {
        t.cohort += 1; t.session += num(c.sessions); t.member += num(c.members); t.survey += num(c.surveys);
        t.exchange += num(c.exchanges); t.answers += num(c.answers) + num(c.survey_answers); t.videos += num(c.videos);
      } else if (i.kind === 'session') { t.session += 1; t.answers += num(c.answers); }
      else if (i.kind === 'survey') { t.survey += 1; t.answers += num(c.answers); }
      else if (i.kind === 'poll') { t.poll += 1; t.answers += num(c.answers); }
      else if (i.kind === 'exchange') { t.exchange += 1; t.videos += num(c.videos); }
    });
    return t;
  }

  function confirmMany(selected) {
    var t = totalsFor(selected);
    var parts = [
      t.cohort ? plural(t.cohort, 'cohort') : '', t.session ? plural(t.session, 'session') : '',
      t.member ? plural(t.member, 'member') : '', t.survey ? plural(t.survey, 'survey') : '',
      t.poll ? plural(t.poll, 'poll') : '', t.exchange ? plural(t.exchange, 'exchange') + (t.videos ? ' with ' + plural(t.videos, 'video') : '') : '',
      t.answers ? plural(t.answers, 'answer') : ''
    ];
    return {
      title: 'Delete ' + plural(t.picked, 'thing') + '?',
      body: list(parts) + ' go. Recordings stay in your Drive. It cannot be undone.',
      action: 'Delete ' + plural(t.picked, 'thing')
    };
  }

  // A refusal in plain words; the database's own sentences are already plain.
  function refusal(err) {
    var m = err && err.message ? String(err.message) : '';
    if (!m) return 'It could not be deleted.';
    if (/permission denied|42501/i.test(m) && !/^Only /.test(m)) return 'You cannot delete that.';
    return m.replace(/^ERROR:\s*/, '');
  }

  var lib = {
    KINDS: KINDS, SECTIONS: SECTIONS, RPC: RPC, marked: marked, plural: plural, list: list, goes: goes, confirmFor: confirmFor,
    factsLine: factsLine, order: order, sections: sections, dedupe: dedupe, covered: covered, marks: marks,
    totalsFor: totalsFor, confirmMany: confirmMany, refusal: refusal
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.DeleteLib = lib;
})(typeof window !== 'undefined' ? window : globalThis);
