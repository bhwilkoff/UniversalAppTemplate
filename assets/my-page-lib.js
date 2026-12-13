// Your page from today (research/inroom): a markdown file made on the phone
// from what this person did in a room, and handed to them. Nothing here
// reaches a network, and nothing here asks anyone for an address; it reads and writes
// this device's own storage and builds a file.
(function (root) {
  var NAME = 'hs-page:';
  function blank(code) { return { v: 1, code: String(code || ''), title: '', questions: [], ideas: [], workbooks: [], reacts: [], notes: [] }; }
  function line(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }

  function load(store, code) {
    try { var r = JSON.parse(store.getItem(NAME + code)); if (r && r.v === 1) { if (!Array.isArray(r.reacts)) r.reacts = []; if (!Array.isArray(r.notes)) r.notes = []; return r; } } catch (e) { /* none yet */ }
    return blank(code);
  }
  function save(store, rec) { try { store.setItem(NAME + rec.code, JSON.stringify(rec)); return true; } catch (e) { return false; } }

  // The question an answer belongs to is its first round's id, so both rounds
  // sit under one question. Returns true when the record changed.
  function noteAnswer(rec, q, answer, round) {
    if (!q || !answer) return false;
    var key = q.of || q.id, r = round || (q.round === 2 ? 2 : 1);
    var e = rec.questions.filter(function (x) { return x.key === key; })[0];
    if (!e) { e = { key: key, prompt: line(q.prompt, 500), kind: q.kind, choices: q.choices || null, points: q.points || null, rounds: {} }; rec.questions.push(e); }
    if (JSON.stringify(e.rounds[r]) === JSON.stringify(answer)) return false;
    e.rounds[r] = answer;
    return true;
  }
  // A quiz question's result, this person's own, kept with the question (QuizLib).
  function noteQuiz(rec, key, mine) { return !!root.QuizLib && root.QuizLib.noteQuiz(rec, key, mine); }
  function noteTable(rec, mark, pts, up) { return !!root.QuizLib && root.QuizLib.noteTable(rec, mark, pts, up); }
  function noteIdea(rec, board, text) {
    var t = line(text, 280);
    if (!t) return false;
    rec.ideas.push({ board: line(board, 300), text: t });
    return true;
  }
  function noteWorkbook(rec, w, a) {
    if (!w || !a) return false;
    var e = rec.workbooks.filter(function (x) { return x.id === w.id; })[0];
    if (!e) { e = { id: w.id, title: line(w.title, 120), blocks: w.blocks || [], a: {} }; rec.workbooks.push(e); }
    if (JSON.stringify(e.a) === JSON.stringify(a)) return false;
    e.a = a;
    return true;
  }
  function noteTitle(rec, title) {
    var t = line(title, 120);
    if (!t || rec.title === t) return false;
    rec.title = t;
    return true;
  }
  // This person's own reactions to a moment (a slide, a question): which emoji and how many
  // times, and where they last stood. Theirs alone; nothing about anyone else is kept.
  // kind: 'e' an emoji (id its words), 's' Agree, Not sure, or Disagree (again to take it back).
  function noteReact(rec, key, label, kind, id) {
    key = line(key, 80);
    if (!key || (kind !== 'e' && kind !== 's')) return false;
    var e = rec.reacts.filter(function (x) { return x.key === key; })[0];
    if (!e) { e = { key: key, label: line(label, 120), e: {}, stance: '' }; rec.reacts.push(e); if (rec.reacts.length > 200) rec.reacts.shift(); }
    if (label && !e.label) e.label = line(label, 120);
    if (kind === 'e') { id = line(id, 20); e.e[id] = (e.e[id] || 0) + 1; }
    else e.stance = e.stance === id ? '' : line(id, 12);
    return true;
  }
  // A note this person wrote for their own table group, kept by its id so a note
  // taken back is taken off the page too. Only notes this person wrote come here.
  function noteGroup(rec, id, text) {
    var t = line(text, 160), k = line(id, 40);
    if (!t || !k) return false;
    if (rec.notes.some(function (x) { return x.id === k; })) return false;
    rec.notes.push({ id: k, text: t });
    if (rec.notes.length > 100) rec.notes.shift();
    return true;
  }
  function forgetGroup(rec, id) {
    var n = rec.notes.length;
    rec.notes = rec.notes.filter(function (x) { return x.id !== id; });
    return rec.notes.length !== n;
  }
  function isEmpty(rec) { return !rec.questions.length && !rec.ideas.length && !rec.workbooks.length && !(rec.reacts || []).length && !(rec.notes || []).length; }

  function quote(s) { return String(s).split(/\r?\n/).map(function (l) { return '> ' + l; }).join('\n'); }
  function said(e, a) {
    if (!a) return '';
    if (e.kind === 'multi') return (a.picks || []).map(function (c) { return (e.choices || [])[c - 1]; }).filter(Boolean).join(', ');
    if (e.kind === 'scale') return String(a.choice);
    if (e.kind === 'choice') return (e.choices || [])[a.choice - 1] || '';
    return typeof a.body === 'string' ? a.body : '';
  }
  function blockAnswer(b, v) {
    if (v == null) return '';
    if (b.type === 'free') return String(v);
    if (b.type === 'choice') return (Array.isArray(v) ? v : []).map(function (i) { return (b.choices || [])[i]; }).filter(Boolean).join(', ');
    if (b.type === 'table') {
      return Object.keys(v).sort().map(function (k) { return k.replace(',', ':') + ' ' + v[k]; }).join('; ');
    }
    return '';
  }

  // The page, as markdown, from this record alone.
  function toMarkdown(rec, date) {
    var out = ['# Your page from today', ''];
    if (rec.title) out.push(rec.title, '');
    if (date) out.push(date, '');
    var top = root.QuizLib ? root.QuizLib.pageTop(rec) : '';
    if (top) out.push(top, '');
    if (isEmpty(rec)) { out.push('Nothing was recorded on this device.', ''); return out.join('\n'); }
    if (rec.questions.length) {
      out.push('## Your answers', '');
      rec.questions.forEach(function (e) {
        out.push('### ' + e.prompt, '');
        var one = said(e, e.rounds[1]), two = said(e, e.rounds[2]);
        if (e.rounds[2]) {
          out.push('- First answer: ' + (one || '(none)'));
          out.push('- Second answer: ' + two);
        } else if (one) out.push('- ' + one);
        if (e.quiz && root.QuizLib) root.QuizLib.pageLines(e).forEach(function (l) { out.push(l); });
        out.push('');
      });
    }
    if ((rec.reacts || []).length) {
      out.push('## Your reactions', '');
      rec.reacts.forEach(function (r) {
        var bits = [];
        if (r.stance) bits.push({ agree: 'Agree', unsure: 'Not sure', disagree: 'Disagree' }[r.stance] || r.stance);
        Object.keys(r.e || {}).forEach(function (k) { bits.push(k + (r.e[k] > 1 ? ' ' + r.e[k] + ' times' : '')); });
        out.push('- ' + (r.label || r.key) + ': ' + (bits.join(', ') || 'none'));
      });
      out.push('');
    }
    if ((rec.notes || []).length) {
      out.push('## Notes you wrote for your group', '');
      rec.notes.forEach(function (n) { out.push('- ' + n.text); });
      out.push('');
    }
    if (rec.ideas.length) {
      out.push('## Ideas you proposed', '');
      rec.ideas.forEach(function (i) { out.push('- ' + i.text); });
      out.push('');
    }
    rec.workbooks.forEach(function (w) {
      out.push('## ' + (w.title || 'Workbook'), '');
      (w.blocks || []).forEach(function (b) {
        if (b.type === 'text') { out.push(quote(b.text), ''); return; }
        var ans = blockAnswer(b, w.a[b.key]);
        out.push('**' + b.text + '**', '', ans ? quote(ans) : '(no answer)', '');
      });
    });
    // Each question this person answered, by its prompt, to come back to.
    if (rec.questions.length) {
      out.push('## Revisit', '');
      rec.questions.forEach(function (e) { out.push('- [ ] ' + e.prompt); });
      out.push('');
    }
    return out.join('\n');
  }
  function fileName(date) { return 'my-page-' + (date || 'today') + '.md'; }

  // Hands the text to the person: a download from an anchor, which iOS Safari
  // honors, and where an anchor cannot download, the text opened in a tab to
  // share from there. env: { document, URL, Blob, open }.
  function give(env, text, name) {
    var doc = env.document, URLo = env.URL, BlobC = env.Blob;
    try {
      var a = doc.createElement('a');
      if ('download' in a) {
        var url = URLo.createObjectURL(new BlobC([text], { type: 'text/markdown;charset=utf-8' }));
        a.href = url; a.download = name; a.rel = 'noopener';
        a.style.display = 'none';
        doc.body.appendChild(a); a.click(); doc.body.removeChild(a);
        env.later && env.later(function () { URLo.revokeObjectURL(url); });
        return { how: 'download' };
      }
    } catch (e) { /* fall through to the tab */ }
    try {
      var tab = URLo.createObjectURL(new BlobC([text], { type: 'text/plain;charset=utf-8' }));
      var w = env.open(tab, '_blank');
      return { how: w ? 'tab' : 'blocked', url: tab };
    } catch (e) { return { how: 'blocked' }; }
  }

  var lib = { NAME: NAME, blank: blank, load: load, save: save, noteAnswer: noteAnswer, noteIdea: noteIdea, noteQuiz: noteQuiz, noteTable: noteTable, noteWorkbook: noteWorkbook, noteTitle: noteTitle, noteReact: noteReact, noteGroup: noteGroup, forgetGroup: forgetGroup, isEmpty: isEmpty, toMarkdown: toMarkdown, fileName: fileName, give: give };
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  else root.MyPage = lib;
})(typeof window !== 'undefined' ? window : globalThis);
