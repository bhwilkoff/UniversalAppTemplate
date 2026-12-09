// A survey's questions as a leader types them (/teach/surveys/new/ and
// /teach/surveys/survey/): each question's kind, its words, its choices,
// and for one choice an optional box for saying more; Move up, Move down,
// and Remove; Add a question. SurveyEditor.attach(mount, questions) returns
// { get } with the questions as typed, for SurveyLib.checkSurvey.
(function () {
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function field(label, input, hint) {
    var lab = el('label');
    lab.appendChild(el('span', 'ui-edit-label', label));
    if (hint) lab.appendChild(el('span', 'hint', hint));
    lab.appendChild(input);
    return lab;
  }
  function iconButton(name, label, onClick) {
    var b = window.UI.button('', 'ui-edit-button', onClick);
    b.appendChild(window.UI.icon(name));
    b.setAttribute('aria-label', label);
    b.title = label;
    return b;
  }

  function attach(mount, questions) {
    var K = window.SurveyLib.KINDS;
    var data = (questions || []).map(function (q) { return Object.assign({}, q, { choices: (q.choices || []).slice() }); });
    var list = el('ol', 'ui-edit-rows');
    var add = window.UI.button('Add a question', 'btn-secondary small', function () {
      // The leader's own questions go before the last one for any cohort.
      var at = data.length && data[data.length - 1].id === 'change-one' ? data.length - 1 : data.length;
      data.splice(at, 0, { kind: 'choice', prompt: '', choices: [] });
      draw(at);
    });
    mount.replaceChildren(list, add);

    function draw(focusAt) {
      list.replaceChildren();
      data.forEach(function (q, i) {
        var li = el('li', 'ui-edit-row'), box = el('div', 'ui-edit-fields');
        var kind = el('select');
        Object.keys(K).forEach(function (k) { var o = el('option', null, K[k]); o.value = k; kind.appendChild(o); });
        kind.value = q.kind;
        var prompt = el('input');
        prompt.maxLength = 300;
        prompt.value = q.prompt || '';
        prompt.addEventListener('input', function () { q.prompt = prompt.value; });
        var choices = el('textarea');
        choices.rows = 4;
        choices.value = (q.choices || []).join('\n');
        choices.addEventListener('input', function () { q.choices = choices.value.split('\n'); });
        var more = el('input');
        more.maxLength = 120;
        more.value = q.more || '';
        more.addEventListener('input', function () { q.more = more.value; });
        var asked = field('Question', prompt);
        asked.className = 'is-long';
        var choiceField = field('Choices', choices, 'One per line');
        var moreField = field('Say more (optional)', more);
        function shown() {
          choiceField.hidden = q.kind === 'open';
          moreField.hidden = q.kind !== 'choice';
        }
        kind.addEventListener('change', function () { q.kind = kind.value; shown(); });
        box.appendChild(field('Kind', kind));
        box.appendChild(asked);
        box.appendChild(choiceField);
        box.appendChild(moreField);
        shown();
        li.appendChild(box);
        var side = el('div', 'ui-edit-side');
        var up = iconButton('arrow-up', 'Move up', function () { data.splice(i - 1, 0, data.splice(i, 1)[0]); draw(); });
        up.disabled = i === 0;
        var down = iconButton('arrow-down', 'Move down', function () { data.splice(i + 1, 0, data.splice(i, 1)[0]); draw(); });
        down.disabled = i === data.length - 1;
        var rm = iconButton('trash', 'Remove', function () { data.splice(i, 1); draw(); });
        side.appendChild(up); side.appendChild(down); side.appendChild(rm);
        li.appendChild(side);
        list.appendChild(li);
        if (focusAt === i) setTimeout(function () { prompt.focus(); });
      });
      list.hidden = !data.length;
      add.disabled = data.length >= 20;
    }
    draw();
    return { get: function () { return data.map(function (q) { return Object.assign({}, q); }); } };
  }

  window.SurveyEditor = { attach: attach };
})();
