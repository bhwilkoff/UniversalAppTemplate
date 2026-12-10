# Z14b: CodeQL's first findings on the site branch, triaged

December 10, 2026. CodeQL (`.github/workflows/codeql.yml`, Ben's choice)
reported 29 open alerts on `site`. I read each one in the code.

- Two were real and are **fixed in code** (commit 74ac2f987): weak
  randomness in the recorder's session id and in a check script's throwaway
  secret.
- The rest are false positives, test code, or a copy of a third-party model.

Dismissing alerts is Ben's call; my attempt to dismiss them was refused,
rightly. Each row says what I recommend and why, so he can dismiss them on
GitHub under Security, Code scanning, or allow me to.

| # | Rule | Severity | Where | Recommendation | Why |
|---|---|---|---|---|---|
| 1 | `js/insecure-randomness` | high | `tools/rooms/check-works.mjs:5` | **Fixed in code** | Now `crypto.getRandomValues` / `crypto.randomUUID` (commit 74ac2f987); closes on the next CodeQL run. |
| 2 | `js/insecure-randomness` | high | `tools/session-recorder/extension/background.js:60` | **Fixed in code** | Now `crypto.getRandomValues` / `crypto.randomUUID` (commit 74ac2f987); closes on the next CodeQL run. |
| 3 | `js/xss-through-dom` | high | `assets/exchange-recorder.js:226` | Dismiss: false positive | The video `src` is a `blob:` URL of the person's own file, shown only to them. |
| 4 | `js/xss-through-dom` | high | `assets/exchange-recorder.js:266` | Dismiss: false positive | The video `src` is a `blob:` URL of the person's own file, shown only to them. |
| 5 | `js/xss-through-dom` | high | `assets/guide.js:17` | Dismiss: false positive | The `href` is always a same-site path with the slug through `encodeURIComponent`. |
| 6 | `js/xss-through-dom` | high | `assets/ideas-at-play/a-line-that-predicts-earnings-673b65.html:1017` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 7 | `js/xss-through-dom` | high | `assets/ideas-at-play/confounder-collider-or-neutral-choosing-controls-on-the-tita-aae519.html:590` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 8 | `js/xss-through-dom` | high | `assets/ideas-at-play/quantity-or-variety-the-suspect-eliminator-483fd8.html:727` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 9 | `js/xss-through-dom` | high | `assets/ideas-at-play/quantity-or-variety-the-suspect-eliminator-483fd8.html:775` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 10 | `js/xss-through-dom` | high | `assets/ideas-at-play/rent-control-modelled-with-utility-who-gains-who-loses-and-w-7827d7.html:387` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 11 | `js/xss-through-dom` | high | `assets/ideas-at-play/same-estimator-four-ways-to-assign-treatment-1835bc.html:587` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 12 | `js/xss-through-dom` | high | `assets/ideas-at-play/subclassification-on-the-titanic-20aef4.html:607` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 13 | `js/xss-through-dom` | high | `assets/ideas-at-play/sort-the-lalonde-columns-11be66.html:992` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 14 | `js/xss-through-dom` | high | `assets/ideas-at-play/unconfoundedness-common-support-and-which-effect-you-want-1b87c6.html:656` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 15 | `js/reflected-xss` | high | `tools/test/fixtures/panel-render.mjs:51` | Dismiss: used in tests | Test code over fixed fixtures; never runs in a page. |
| 16 | `js/incomplete-url-substring-sanitization` | high | `supabase/functions/github-tick/tick.js:23` | Dismiss: false positive | `aud` is wrapped in an array and `Array.includes` compares whole strings. |
| 17 | `js/incomplete-url-substring-sanitization` | high | `supabase/functions/session-read/logic.js:22` | Dismiss: false positive | `aud` is wrapped in an array and `Array.includes` compares whole strings. |
| 18 | `js/incomplete-url-substring-sanitization` | high | `tools/test/calendar-lib.test.mjs:84` | Dismiss: used in tests | Test code over fixed fixtures; never runs in a page. |
| 19 | `js/incomplete-url-substring-sanitization` | high | `tools/test/calendar-lib.test.mjs:90` | Dismiss: used in tests | Test code over fixed fixtures; never runs in a page. |
| 20 | `js/overly-large-range` | medium | `assets/ideas-at-play/truth-in-r-b317c2.html:469` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 21 | `js/overly-large-range` | medium | `assets/ideas-at-play/truth-in-r-b317c2.html:469` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 22 | `js/double-escaping` | high | `supabase/functions/session-read/logic.js:113` | Dismiss: false positive | Deliberate: Drive double-escapes caption text, so `&amp;` is decoded first; the result is text, never HTML. |
| 23 | `js/incomplete-sanitization` | high | `assets/slides-lib.js:322` | Dismiss: false positive | Escapes underscores in slide Markdown so blanks render; not a security sanitizer. |
| 24 | `js/incomplete-multi-character-sanitization` | high | `assets/ideas-at-play/ten-fallacies-to-avoid-skeleton-forms-29d5e1.html:441` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 25 | `js/incomplete-multi-character-sanitization` | high | `assets/ideas-at-play/the-two-lenses-argument-h-43b3cd.html:387` | Dismiss: won't fix | A CC BY 4.0 copy of an Ideas at Play model, served as published (DECISIONS.md B2); not Human Shaped code. Optionally exclude the folder from CodeQL. |
| 26 | `js/incomplete-multi-character-sanitization` | high | `tools/test/design-kit.test.mjs:26` | Dismiss: used in tests | Test code over fixed fixtures; never runs in a page. |
| 27 | `js/incomplete-multi-character-sanitization` | high | `tools/test/design-kit.test.mjs:77` | Dismiss: used in tests | Test code over fixed fixtures; never runs in a page. |
| 28 | `js/incomplete-multi-character-sanitization` | high | `tools/test/panel-words.test.mjs:135` | Dismiss: used in tests | Test code over fixed fixtures; never runs in a page. |
| 29 | `js/unvalidated-dynamic-method-call` | high | `tools/board/device-check.mjs:34` | Dismiss: used in tests | A local device check evaluating its own fixed functions in a tab it opened on 127.0.0.1; never deployed. |
