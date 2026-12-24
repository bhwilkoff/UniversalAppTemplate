"use strict";

/* An app's numbers: the table on the first screen, and each app's Downloads, Use, Search,
   Stability, Reviews, Social, Posts, Stores, Workflows, and Sources pages, and one for each crash. Every total and comparison is worked out by
   tools/readings.py; this file puts them into words and draws them. */

const RANGES = [{ id: "28", name: "28 days" }, { id: "90", name: "90 days" }, { id: "all", name: "All" }];
const TABLE_ROWS = 10;

const dayName = (iso, year) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
const figure = (v, digits = 0) => v == null ? "Not read" : Number(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const digitsOf = (s) => (s.kind === "mean" ? 1 : s.digits || 0);

/* The change against the same length before, or null when either side was not read whole. */
function changeWords(span, s) {
  if (!span || span.prior == null) return null;
  const digits = digitsOf(s), before = s.kind === "level" ? dayName(span.prior_on) : `the ${span.length} days before`;
  const a = Number(Number(span.value).toFixed(digits)), b = Number(Number(span.prior).toFixed(digits));
  if (a === b) return s.kind === "level" ? `Same as on ${before}` : `Same as ${before}`;
  if (s.kind === "mean") return `Was ${figure(b, digits)} in ${before}`;
  if (s.kind === "level" || b < 10) return `${a > b ? "Up" : "Down"} from ${figure(b, digits)} ${s.kind === "level" ? "on" : "in"} ${before}`;
  const pct = Math.round((Math.abs(a - b) / b) * 100);
  return pct === 0 ? `About the same as ${before}` : pct >= 1000 ? `Up from ${figure(b)} in ${before}` : `${a > b ? "Up" : "Down"} ${pct}% from ${before}`;
}

/* The days a number covers. A span with days missing says how many were read. */
function spanWords(span, s) {
  if (s.kind === "level") return `On ${dayName(span.through)}`;
  const covered = span.days < span.length ? `, ${span.days} of ${span.length} days read` : "";
  return `${dayName(span.from)} to ${dayName(span.through)}${covered}`;
}

const ABSENT = { off: "Not set up", unread: "Not read", withheld: "Too few to show", empty: "No days yet", na: "" };

/* One cell of the first screen's table: the figure, and one short line under it. */
function cellWords(cell, col) {
  if (!cell || cell.state !== "ok") {
    const state = cell ? cell.state : "off";
    if ((state === "withheld" || state === "empty") && /rating/i.test(col.name)) return { figure: null, note: "No rating yet" };
    return { figure: null, note: (state in ABSENT ? ABSENT[state] : ABSENT.unread) + (cell && cell.code ? ` (${cell.code})` : "") };
  }
  const notes = [];
  if (cell.days != null && cell.days < cell.length) notes.push(`in ${cell.days} days`);
  else if (cell.prior != null) {
    const digits = digitsOf(col), a = Number(cell.value.toFixed(digits)), b = Number(cell.prior.toFixed(digits));
    if (a === b) notes.push("no change");
    else if (col.kind === "level" || b < 10) notes.push(`was ${figure(b, digits)}`);
    else { const pct = Math.round((Math.abs(a - b) / b) * 100); notes.push(pct ? `${a > b ? "up" : "down"} ${pct}%` : "about the same"); }
  }
  if (cell.count != null) notes.push(`${figure(cell.count)} ${cell.count === 1 ? "rating" : "ratings"}`);
  if (cell.late) notes.push(`as of ${dayName(cell.through)}`);
  return { figure: figure(cell.value, digitsOf(col)), note: notes.join(", ") };
}

/* Which apps get a row, which columns anyone has, and which apps have nothing yet. */
function numbersTable(data) {
  const apps = (data.apps || []).filter((a) => a.kind === "app" && a.active !== false && a.numbers);
  const has = (a) => Object.values(a.numbers.cells).some((c) => c.state === "ok");
  const rows = apps.filter(has);
  return { rows, none: apps.filter((a) => !has(a)), columns: (data.number_columns || []).filter((c) => rows.some((a) => (a.numbers.cells[c.id] || {}).state === "ok")) };
}

/* [{day, value}] for a stored series over a range. A day not read stays null; a source that lists only
   days on which something happened has a zero for a day it skipped. */
function pointsOf(stored, range, sparse) {
  const start = Date.parse(stored.start + "T00:00:00Z");
  const all = stored.values.map((value, i) => ({ day: new Date(start + i * 86400000).toISOString().slice(0, 10), value: value == null && sparse ? 0 : value }));
  return range === "all" ? all : all.slice(-Number(range));
}

/* The top of an axis: a round number at or above the largest value. */
function roundTop(max) {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const top = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((v) => v >= max);
  return max <= 5 ? Math.max(1, Math.ceil(max)) : top;
}

/* An SVG path with a break at every day not read, and the days that stand alone between breaks. */
function linePath(points, x, y) {
  let d = "", open = false;
  const alone = [];
  points.forEach((p, i) => {
    if (p.value == null) { open = false; return; }
    d += `${open ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`;
    if (!open && (i === points.length - 1 || points[i + 1].value == null)) alone.push(i);
    open = true;
  });
  return { d, alone };
}

/* The pages an app has: only a group with something in it. */
function groupsOf(doc) {
  const t = doc.tables || [];
  const any = (...keys) => keys.some((k) => (doc[k] || []).length);
  const extra = {
    downloads: () => !!doc.listing,
    search: () => any("sitemaps", "not_indexed") || !!(doc.searches && (doc.searches.rising.length || doc.searches.falling.length)),
    stability: () => any("crashes", "rates", "figures", "roku_versions"),
    reviews: () => any("reviews", "asks", "loves"),
    social: () => any("mentions", "issues"),
    program: () => !!doc.program || any("posts"),
    stores: () => any("stores"),
    workflows: () => Array.isArray(doc.workflows),     // none found is an answer too
  };
  const has = (g) => doc.series.some((s) => s.group === g) || t.some((x) => x.group === g) || !!(extra[g] && extra[g]());
  return [...doc.groups.filter((g) => has(g.id)), ...((doc.sources || []).length ? [{ id: "sources", name: "Sources" }] : [])];
}

const SOURCE_WORDS = { ok: "Read", off: "Not set up", unread: "Not read", withheld: "Too few to show" };

/* For each of the last `days` days up to the newest post, how many posts each network got. */
function cadence(posts, days = 30) {
  if (!posts.length) return null;
  const last = posts.reduce((a, p) => (p.date > a ? p.date : a), posts[0].date);
  const end = Date.parse(last + "T00:00:00Z");
  const dates = Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * 86400000).toISOString().slice(0, 10));
  const names = [...new Set(posts.map((p) => p.where))].sort();
  return { dates, rows: names.map((name) => ({ name, counts: dates.map((d) => posts.filter((p) => p.where === name && p.date === d).length) })) };
}

/* The share that installed, or null when nobody visited. */
const share = (part, of) => (of ? Math.round((part / of) * 100) : null);

let regions = null;
const countryName = (code) => {
  try { regions = regions || new Intl.DisplayNames(["en"], { type: "region" }); return /^[A-Z]{2}$/.test(code) ? regions.of(code) : code; } catch (e) { return code; }
};

/* ------------------------------------------------------------------ drawing */

function numbersPage({ h, svgEl, link }) {
  const cache = {};
  let range = "90";

  /* Twelve weeks on a scale the whole column shares, so two apps' lines can be compared. */
  function spark(weeks, top) {
    const W = 84, H = 20, x = (i) => 2 + (i / (weeks.length - 1)) * (W - 6), y = (v) => H - 3 - (v / top) * (H - 6);
    const { d } = linePath(weeks.map((value) => ({ value })), x, y);
    const last = weeks.length - 1;
    return svgEl("svg", { class: "nspark", width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" },
      svgEl("path", { d, class: "nline thin" }), weeks[last] == null ? null : svgEl("circle", { cx: x(last), cy: y(weeks[last]), r: 2.5, class: "ndot" }));
  }

  function fleetNumbers(data) {
    const { rows, none, columns } = numbersTable(data);
    if (!rows.length) return null;
    const tops = Object.fromEntries(columns.map((c) => [c.id, Math.max(1, ...rows.flatMap((a) => (a.numbers.cells[c.id] || {}).weeks || []))]));
    const summed = columns.filter((c) => c.kind === "sum").length;
    return h("section", { class: "numbers" }, h("h2", { text: "Numbers" }),
      h("p", { class: "muted small", text: `${summed ? "The last 28 days read, against the 28 before. " : ""}Each store counts in its own way, so nothing is added up.` }),
      h("table", { class: "ntable", role: "table" },
        h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, h("th", { scope: "col", role: "columnheader" }, h("span", { class: "vh", text: "App" })), columns.map((c) => h("th", { scope: "col", role: "columnheader", text: c.name })))),
        h("tbody", { role: "rowgroup" }, rows.map((a) => h("tr", { role: "row" }, h("th", { scope: "row", role: "rowheader" }, link(`#/app/${a.id}`, a.name)),
          columns.map((c) => {
            const cell = a.numbers.cells[c.id], w = cellWords(cell, c);
            return h("td", { role: "cell", "data-col": c.name, class: cell && cell.state === "na" ? "na" : null },
              w.figure ? link(`#/app/${a.id}/number/${c.id}`, w.figure, "nfig") : null,
              w.note ? h("span", { class: "nnote", text: w.note }) : cell && cell.state === "na" ? h("span", { class: "vh", text: "Does not apply" }) : null,
              cell && cell.weeks && cell.weeks.filter((v) => v != null).length > 1 ? spark(cell.weeks, tops[c.id]) : null);
          }))))),
      none.length ? h("p", { class: "muted small" }, "No numbers yet: ", none.flatMap((a, i) => [i ? ", " : "", link(`#/app/${a.id}`, a.name)]), ".") : null);
  }

  /* A dated line with a readout that follows the pointer or the arrow keys. */
  function chart(s, points, tall) {
    const digits = digitsOf(s), values = points.map((p) => p.value).filter((v) => v != null);
    const box = h("div", { class: `nchart${tall ? " tall" : ""}` });
    if (values.length < 2) { box.append(h("p", { class: "muted small", text: "One day read so far. A line needs two." })); return box; }
    const rating = s.group === "reviews", place = s.kind === "mean";
    const lo = rating || place ? 1 : 0, hi = rating ? 5 : Math.max(lo + 1, roundTop(Math.max(...values)));
    const W = 560, H = tall ? 240 : 150, L = 6, R = 10, T = 18, B = 20;
    const x = (i) => L + (i / (points.length - 1)) * (W - L - R);
    const y = (v) => { const f = (v - lo) / (hi - lo); return place ? T + f * (H - T - B) : H - B - f * (H - T - B); };
    const { d, alone } = linePath(points, x, y);
    let last = points.length - 1; while (points[last].value == null) last--;
    const grid = [lo, (lo + hi) / 2, hi].map((v) => svgEl("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === (place ? hi : lo) ? "nbase" : "ngrid" }));
    const label = `${s.name}, ${dayName(points[0].day)} to ${dayName(points[last].day)}. Latest ${figure(points[last].value, digits)}, highest ${figure(Math.max(...values), digits)}, lowest ${figure(Math.min(...values), digits)}.`;
    const hair = svgEl("line", { y1: T, y2: H - B, class: "nhair", visibility: "hidden" }), ring = svgEl("circle", { r: 4.5, class: "ndot ring", visibility: "hidden" });
    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "nsvg", role: "img", "aria-label": `${label} Use the left and right arrow keys to read a day.`, tabindex: "0" }, ...grid, hair,
      svgEl("path", { d, class: "nline" }), ...alone.map((i) => svgEl("circle", { cx: x(i), cy: y(points[i].value), r: 2, class: "ndot" })),
      svgEl("circle", { cx: x(last), cy: y(points[last].value), r: 4.5, class: "ndot ring" }), ring);
    const topMark = h("span", { class: "ntop", text: figure(place ? lo : hi, 0) });
    const tip = h("div", { class: "ntip", hidden: true }), said = h("span", { class: "vh", "aria-live": "polite" });
    let at = last;
    const read = (i, speak) => {
      at = Math.max(0, Math.min(points.length - 1, i));
      const p = points[at], words = p.value == null ? "Not read" : figure(p.value, digits);
      hair.setAttribute("x1", x(at)); hair.setAttribute("x2", x(at)); hair.setAttribute("visibility", "visible");
      ring.setAttribute("visibility", p.value == null ? "hidden" : "visible");
      if (p.value != null) { ring.setAttribute("cx", x(at)); ring.setAttribute("cy", y(p.value)); }
      tip.replaceChildren(h("strong", { text: words }), h("span", { text: dayName(p.day, true) }));
      tip.hidden = false;
      tip.style.setProperty("--at", `${(x(at) / W) * 100}%`);
      tip.classList.toggle("left", x(at) > W * 0.6);
      if (speak) said.textContent = `${dayName(p.day)}: ${words}`;
    };
    const clear = () => { hair.setAttribute("visibility", "hidden"); ring.setAttribute("visibility", "hidden"); tip.hidden = true; };
    const near = (e) => { const r = svg.getBoundingClientRect(); return Math.round((((e.clientX - r.left) / r.width) * W - L) / (W - L - R) * (points.length - 1)); };
    svg.addEventListener("pointermove", (e) => read(near(e)));
    svg.addEventListener("pointerdown", (e) => read(near(e)));
    svg.addEventListener("pointerleave", clear);
    svg.addEventListener("focus", () => read(at, true));
    svg.addEventListener("blur", clear);
    svg.addEventListener("keydown", (e) => {
      const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: points.length - 1 }[e.key];
      if (to === undefined) { if (e.key === "Escape") clear(); return; }
      e.preventDefault(); read(to, true);
    });
    box.append(topMark, svg, tip, said, h("div", { class: "nends" }, h("span", { text: dayName(points[0].day) }), h("span", { text: dayName(points[points.length - 1].day) })));
    return box;
  }

  function rangePicker(redraw) {
    return h("div", { class: "nranges", role: "group", "aria-label": "Days shown" }, RANGES.map((r) => h("button", { type: "button", "aria-pressed": String(r.id === range), onclick: () => { range = r.id; redraw(r.id); } }, r.name)));
  }

  function block(app, s, stored) {
    const span = s.spans[range], change = changeWords(span, s);
    return h("section", { class: "nblock" },
      h("h3", {}, link(`#/app/${app.id}/number/${s.id}`, s.name)),
      h("p", { class: "nbig", text: figure(span.value, digitsOf(s)) }),
      h("p", { class: "nsub" }, change || spanWords(span, s), span.late ? h("span", { class: "warn", text: ` As of ${dayName(span.through)}.` }) : null, s.kind === "mean" && s.note ? `. ${s.note}` : null),
      chart(s, pointsOf(stored, range, s.sparse)));
  }

  /* The rest of a list. The first new row takes the focus the button had. */
  function reveal(into, rows, button) {
    into.append(...rows);
    rows[0].tabIndex = -1;
    rows[0].focus();
    button.remove();
  }

  const plural = (n, one, many) => `${figure(n)} ${n === 1 ? one : many}`;
  const HEADS = { count: "", country: "", shown: "Times shown", place: "Place" };

  /* A split: the name, the count with a bar on the table's own scale, and any other columns. */
  function table(t) {
    const top = Math.max(1, ...t.rows.map((r) => r[1])), bars = t.group !== "search" || t.columns.length === 1;
    const name = (r) => {
      if (t.columns[0] === "country") return countryName(r[0]);
      if (/^https:\/\//.test(r[0])) { let p = r[0].replace(/^https:\/\/[^/]+/, ""); try { p = decodeURIComponent(p); } catch (e) { /* shown as it came */ } return link(r[0], p || "/"); }
      return /^[A-Z]+$/.test(r[0]) && t.id === "search-devices" ? r[0][0] + r[0].slice(1).toLowerCase() : r[0];
    };
    const row = (r) => h("tr", {}, h("th", { scope: "row" }, name(r)),
      h("td", { class: "num" }, figure(r[1])), bars ? h("td", { class: "nbarcell", "aria-hidden": "true" }, bar(r[1] / top)) : null,
      t.columns.slice(1).map((c, i) => h("td", { class: "num", text: r[i + 2] == null ? "" : figure(r[i + 2], c === "place" ? 1 : 0) })));
    const bar = (f) => { const b = h("span", { class: "nbar" }); b.style.setProperty("--w", `${Math.max(f * 100, f ? 1 : 0)}%`); return b; };
    const body = h("tbody", {}, t.rows.slice(0, TABLE_ROWS).map(row));
    const more = t.rows.length > TABLE_ROWS ? h("button", { type: "button", class: "copy", onclick: () => reveal(body, t.rows.slice(TABLE_ROWS).map(row), more) }, `Show all ${t.rows.length}`) : null;
    const largest = t.largest ? `The largest ${t.largest}. ` : "";
    const when = !t.period ? "" : t.period[0] ? `${dayName(t.period[0])} to ${dayName(t.period[1])}` : t.period[1] ? `${largest}Up to ${dayName(t.period[1])}. The store gives no first day.` : "";
    return h("section", { class: "nsplit" }, h("h3", { text: t.name }), when ? h("p", { class: "nsub", text: when }) : null,
      h("table", { class: "nrows" }, t.columns.length > 1 ? h("thead", {}, h("tr", {}, h("th", {}, h("span", { class: "vh", text: "Name" })), h("th", { class: "num", text: "Clicks" }), t.columns.slice(1).map((c) => h("th", { class: "num", text: HEADS[c] })))) : null, body), more);
  }

  const crashTitle = (c) => [h("strong", { text: c.kind }), c.where || c.error ? [" in ", h("code", { text: c.where || c.error })] : c.location ? `: ${c.location}` : null];

  function crashList(app, list) {
    if (!list.length) return null;
    return h("section", {}, h("h2", { text: "Crashes and freezes on Android" }),
      h("ul", { class: "nlist" }, list.map((c) => h("li", {},
        h("a", { class: "nrowlink", href: `#/app/${app.id}/crash/${c.id}` }, crashTitle(c)),
        h("span", { class: "nsub block", text: `${c.people == null ? "" : `${plural(c.people, "person", "people")}. `}${c.last ? `Last on ${dayName(c.last)}. ` : ""}${c.live ? "Still in the live version." : "Not in the live version."}${c.fix ? " A fix is written." : ""}` })))));
  }

  function crashPage(app, c) {
    const builds = c.first_build == null ? null : c.first_build === c.last_build ? `${c.first_build}` : `${c.first_build} to ${c.last_build}`;
    const facts = [["Error", c.error], ["Method", c.where], ["Where", c.location], ["Our code", c.ours],
      ["People", c.people == null ? null : figure(c.people)], ["Reports", c.reports == null ? null : figure(c.reports)],
      ["Builds", builds], ["Android API", c.android], ["Last seen", c.last ? dayName(c.last, true) : null],
      ["In the live version", c.live ? "Yes" : "No"], ["Live build", c.live_build], ["Fix", c.fix_state],
      ["What was wrong", c.fix_what], ["The change", c.fix_how], ["Fixed in", [c.fix_version, c.fix_build ? `build ${c.fix_build}` : null].filter(Boolean).join(", ")]];
    return h("div", {}, h("p", { class: "crumb" }, h("a", { href: `#/app/${app.id}/stability` }, "Stability")),
      h("h2", {}, crashTitle(c)),
      h("dl", { class: "facts nfacts" }, facts.filter(([, v]) => v != null && v !== "").flatMap(([k, v]) => [h("dt", { text: k }),
        h("dd", {}, k === "Method" || k === "Our code" || k === "Error" ? h("code", { text: String(v) }) : String(v))])));
  }

  function versionList(list) {
    if (!list.length) return null;
    return h("section", {}, h("h2", { text: "Versions seen on Roku devices" }),
      h("table", { class: "nrows" }, h("thead", {}, h("tr", {}, h("th", { text: "Version" }), h("th", { class: "num", text: "First seen" }), h("th", { class: "num", text: "Last seen" }))),
        h("tbody", {}, list.map((v) => h("tr", {}, h("th", { scope: "row", text: v.version }), h("td", { class: "num", text: dayName(v.first) }), h("td", { class: "num", text: dayName(v.last) }))))));
  }

  const pathOf = (url) => { const p = url.replace(/^https:\/\/[^/]+/, "") || "/"; try { return decodeURIComponent(p); } catch (e) { return p; } };

  function sitemapTable(list) {
    if (!list.length) return null;
    const heads = [["errors", "Errors"], ["warnings", "Warnings"], ["submitted", "Submitted"], ["indexed", "Indexed"]];
    return h("section", {}, h("h2", { text: "Sitemaps" }),
      h("table", { class: "nrows" }, h("thead", {}, h("tr", {}, h("th", { text: "Sitemap" }), heads.map(([, name]) => h("th", { class: "num", text: name })))),
        h("tbody", {}, list.map((m) => h("tr", {}, h("th", { scope: "row" }, link(m.url, pathOf(m.url)),
          h("span", { class: "nsub block", text: [m.sent && `Sent ${dayName(m.sent)}`, m.read && `Google read it ${dayName(m.read)}`, m.pending && "Waiting to be read"].filter(Boolean).join(". ") })),
          heads.map(([k]) => h("td", { class: k === "errors" && m[k] ? "num warn" : "num", text: m[k] == null ? "" : figure(m[k]) })))))));
  }

  function movedTables(searches) {
    if (!searches) return null;
    const draw = (title, list) => {
      if (!list.length) return null;
      const row = (r) => h("tr", {}, h("th", { scope: "row", text: r.search }), h("td", { class: "num", text: figure(r.clicks) }), h("td", { class: "num", text: figure(r.before) }),
        h("td", { class: "num", text: r.place == null ? "" : figure(r.place, 1) }), h("td", { class: "num", text: r.place_before == null ? "" : figure(r.place_before, 1) }));
      const body = h("tbody", {}, list.slice(0, TABLE_ROWS).map(row));
      const more = list.length > TABLE_ROWS ? h("button", { type: "button", class: "copy", onclick: () => reveal(body, list.slice(TABLE_ROWS).map(row), more) }, `Show all ${list.length}`) : null;
      return h("section", { class: "nsplit" }, h("h3", { text: title }), h("p", { class: "nsub", text: "Clicks in 28 days, and in the 28 before." }),
        h("table", { class: "nrows nmoved" }, h("thead", {}, h("tr", {}, ["Search", "Clicks", "Before", "Place", "Was"].map((t, i) => h("th", { class: i ? "num" : null, text: t })))), body), more);
    };
    const both = [draw("Rising searches", searches.rising), draw("Falling searches", searches.falling)].filter(Boolean);
    return both.length ? h("div", { class: "nsplits" }, both) : null;
  }

  function listingBlock(app, l, series) {
    if (!l) return null;
    const pct = share(l.installs, l.visitors), has = (id) => series.some((s) => s.id === id);
    return h("section", {}, h("h2", { text: "Google Play listing" }),
      h("p", { class: "nbig", text: pct == null ? "No visitors" : `${pct}% installed` }),
      h("p", { class: "nsub", text: `${plural(l.installs, "install", "installs")} from ${plural(l.visitors, "visitor", "visitors")} in 28 days${l.as_of ? `, up to ${dayName(l.as_of)}` : ""}. Installs through the listing only.` }),
      h("p", { class: "nlinks" }, [["play-page-visitors", "Visitors by day"], ["play-page-installs", "Installs by day"], ["play-conversion", "Share by day"]]
        .filter(([id]) => has(id)).map(([id, name]) => link(`#/app/${app.id}/number/${id}`, name))));
  }

  function long(list, draw) {
    const ul = h("ul", { class: "nlist" }, list.slice(0, TABLE_ROWS).map(draw));
    const more = list.length > TABLE_ROWS ? h("button", { type: "button", class: "copy", onclick: () => reveal(ul, list.slice(TABLE_ROWS).map(draw), more) }, `Show all ${list.length}`) : null;
    return [ul, more];
  }

  const reviewList = (list) => (list.length ? h("section", {}, h("h2", { text: "What folks wrote" }), long(list, (r) => h("li", {},
    h("strong", { text: `${r.stars} ${r.stars === 1 ? "star" : "stars"}` }), r.title ? ` ${r.title}` : "", h("p", { text: r.text }),
    h("span", { class: "nsub block", text: `${r.store}, ${dayName(r.date, true)}${r.answered ? ". Answered." : ""}` })))) : null);

  const mentionList = (list) => (list.length ? h("section", {}, h("h2", { text: "Said elsewhere" }), long(list, (m) => h("li", {},
    h("p", { text: m.text }), h("span", { class: "nsub block" }, link(m.url, m.where), `, ${dayName(m.date, true)}`)))) : null);

  const COUNTS = [["likes", "like", "likes"], ["reposts", "repost", "reposts"], ["replies", "reply", "replies"], ["views", "view", "views"]];
  const counted = (p) => COUNTS.filter(([k]) => p[k]).map(([k, one, many]) => `, ${plural(p[k], one, many)}`).join("");

  const postList = (list) => (list.length ? h("section", {}, h("h2", { text: "Every post" }), long(list, (p) => h("li", {},
    h("p", { text: p.text }), h("span", { class: "nsub block" }, p.url ? link(p.url, p.where) : p.where,
      `, ${[dayName(p.date, true), p.format, p.slot].filter(Boolean).join(", ")}${counted(p)}${p.state ? `. ${p.state}.` : ""}`)))) : null);

  function programBlock(program, posts) {
    const parts = [];
    if (program) {
      const totals = [program.totalPosts != null && `${figure(program.totalPosts)} still up`, program.measured != null && `${figure(program.measured)} readings taken`,
        program.deleted ? `${figure(program.deleted)} deleted` : null, program.unverified ? `${figure(program.unverified)} not checked` : null].filter(Boolean);
      parts.push(h("section", {}, h("h2", { text: "By network" }), totals.length ? h("p", { class: "nsub", text: `${totals.join(", ")}.` }) : null,
        h("ul", { class: "nlist" }, program.networks.map((n) => h("li", {}, h("strong", { text: n.name }),
          h("span", { class: "nsub block", text: [n.posts != null && plural(n.posts, "post", "posts"), n.measured != null && `${figure(n.measured)} measured`,
            ...(n.measured ? COUNTS.map(([k, one, many]) => n[k] != null && plural(n[k], one, many)) : []),
            n.followers != null && plural(n.followers, "follower", "followers"), n.channel_views != null && plural(n.channel_views, "channel view", "channel views"),
            n.unread && "Followers not read"].filter(Boolean).join(", ") }))))));
    }
    const c = cadence(posts);
    if (c) {
      const top = Math.max(1, ...c.rows.flatMap((r) => r.counts));
      parts.push(h("section", { class: "ncadence" }, h("h2", { text: "Posts each day" }), c.rows.map((r) => {
        const total = r.counts.reduce((a, b) => a + b, 0);
        return h("div", { class: "ncad" }, h("span", { class: "ncadname", text: r.name }),
          svgEl("svg", { viewBox: `0 0 ${r.counts.length * 10} 24`, preserveAspectRatio: "none", role: "img", "aria-label": `${r.name}: ${total} posts in 30 days, at most ${Math.max(...r.counts)} in a day` },
            svgEl("line", { x1: 0, x2: r.counts.length * 10, y1: 23.5, y2: 23.5, class: "ngrid" }),
            ...r.counts.map((v, i) => (v ? svgEl("rect", { x: i * 10 + 1, y: 23 - (v / top) * 22, width: 8, height: (v / top) * 22, class: "ndot" }) : null))),
          h("span", { class: "ncadsum", text: figure(total) }));
      }), h("div", { class: "nends ncadends" }, h("span", { text: dayName(c.dates[0]) }), h("span", { text: dayName(c.dates[c.dates.length - 1]) }))));
    }
    return [...parts, postList(posts)];
  }

  function storeTable(list) {
    if (!list.length) return null;
    return h("table", { class: "nrows" }, h("thead", {}, h("tr", {}, h("th", { text: "Store" }), h("th", { text: "State" }), h("th", { class: "num", text: "Version" }))),
      h("tbody", {}, list.map((s) => h("tr", {}, h("th", { scope: "row" }, `${s.store}, ${s.platform}`,
        h("span", { class: "nsub block", text: [s.build && `Build ${s.build}`, s.live && s.live !== s.version && `${s.live} is live`, s.waiting && `Waiting: ${s.waiting}`, s.since && `Since ${dayName(s.since)}`].filter(Boolean).join(". ") })),
        h("td", { text: s.state || "" }), h("td", { class: "num", text: s.version || "" })))));
  }

  const workflowList = (list) => (list.length ? h("ul", { class: "nlist" }, list.map((w) => h("li", {}, w.url ? h("a", { class: "nrowlink", href: w.url, target: "_blank", rel: "noopener" }, w.name) : h("strong", { text: w.name }),
    h("span", { class: `nsub block${w.urgent ? " warn" : ""}`, text: [w.severity, w.text].filter(Boolean).join(". ") })))) : h("p", { class: "muted", text: "Every scheduled run produced something." }));

  const saidList = (title, list) => (list.length ? h("section", {}, h("h2", { text: title }), long(list, (r) => h("li", {},
    h("p", { text: r.text }), h("span", { class: "nsub block", text: `${r.where}, ${dayName(r.date, true)}` })))) : null);

  const issueList = (list) => (list.length ? h("section", {}, h("h2", { text: "Open issues" }), long(list, (i) => h("li", {}, link(i.url, i.text)))) : null);

  const figureList = (list) => (list.length ? h("ul", { class: "nlist" }, list.map((f) => h("li", {}, h("strong", { text: `${Number(f.value).toLocaleString("en-US", { maximumFractionDigits: 3 })}${f.unit}` }), ` ${f.name}`))) : null);

  const notIndexed = (list) => (list.length ? h("section", {}, h("h2", { text: "Not in Google yet" }), long(list, (r) => h("li", {}, link(r.url, r.url.replace(/^https:\/\/[^/]+/, "") || "/"), h("span", { class: "nsub block" }, r.text, r.crawled ? `. Crawled ${dayName(r.crawled)}.` : "", r.canonical ? [" Google keeps ", link(r.canonical, pathOf(r.canonical)), " instead."] : null)))) : null);

  /* Pulse's two lists, at the top of an app's page. What needs attention came with the fleet's own data. */
  function signals(app) {
    const el = h("div", { class: "nsignals" });
    if (!app.numbers || !app.numbers.detail) return el;
    const needs = (app.pulse_data && app.pulse_data.needs) || [];
    const draw = (well, asks = []) => el.replaceChildren(...[["Needs attention", [...needs.map((n) => n.text), ...asks]], ["Going well", well]].filter(([, l]) => l.length)
      .map(([title, l]) => h("section", {}, h("h2", { text: title }), h("ul", { class: "nlist" }, l.map((text) => h("li", { text }))))));
    draw([]);
    // What folks asked for comes from the published file, never data/fleet.json, so a deleted review is not kept.
    load(app.id).then(({ doc }) => draw(doc.well || [], [...(doc.fell || []), ...(doc.asks || []).slice(0, 3).map((a) => `Asked for: ${a.text}`)])).catch(() => {});
    return el;
  }

  function sourceList(doc, when) {
    const order = { unread: 0, withheld: 1, ok: 2, off: 3 };
    return h("table", { class: "nrows" }, h("tbody", {}, [...doc.sources].sort((a, b) => order[a.state] - order[b.state]).map((s) => h("tr", {}, h("th", { scope: "row", text: s.name }),
      h("td", { class: s.state === "unread" ? "warn" : "muted", text: `${SOURCE_WORDS[s.state]}${s.code ? `. It answered ${s.code}.` : ""}` }), h("td", { class: "muted num", text: s.state === "ok" && s.at ? when(s.at) : "" })))));
  }

  function numberPage(app, s, stored, redraw) {
    const span = s.spans[range], change = changeWords(span, s), points = pointsOf(stored, range, s.sparse);
    const rows = [...points].reverse();
    return h("div", {}, h("h2", { text: s.name }), rangePicker(redraw),
      h("p", { class: "nbig", text: figure(span.value, digitsOf(s)) }),
      h("p", { class: "nsub", text: `${spanWords(span, s)}.${change ? ` ${change}.` : ""}` }),
      span.late ? h("p", { class: "warn", text: `Nothing newer than ${dayName(span.through)} has come in.` }) : null,
      s.note ? h("p", { class: "nsub", text: s.note }) : null,
      chart(s, points, true),
      h("table", { class: "nrows days" }, h("thead", {}, h("tr", {}, h("th", { text: "Day" }), h("th", { class: "num", text: s.name }))),
        h("tbody", {}, rows.map((p) => h("tr", {}, h("th", { scope: "row", text: dayName(p.day, true) }), h("td", { class: p.value == null ? "num muted" : "num", text: p.value == null ? "Not read" : figure(p.value, digitsOf(s)) }))))));
  }

  async function read(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(`it answered ${r.status}`);
    return r.json();
  }

  const load = (id) => (cache[id] = cache[id] || Promise.all([read(`data/numbers/${id}.json`), read(`data/series/${id}.json`)])
    .then(([doc, days]) => ({ doc, series: days.series })).catch((e) => { delete cache[id]; throw e; }));

  /* The row of an app's pages. It fills in when the app's own file arrives. */
  function nav(app, part, number) {
    if (!app.numbers || !app.numbers.detail) return null;
    const el = h("nav", { class: "tabs sub", "aria-label": `${app.name} pages` });
    const draw = (groups, active) => el.replaceChildren(...[{ id: "", name: "Overview" }, ...groups].map((g) => h("a", { href: `#/app/${app.id}${g.id ? `/${g.id}` : ""}`, class: g.id === active ? "on" : null, "aria-current": g.id === active ? "page" : null }, g.name)));
    draw([], part);
    load(app.id).then(({ doc }) => draw(groupsOf(doc), part === "number" ? (doc.series.find((s) => s.id === number) || {}).group : part === "crash" ? "stability" : part)).catch(() => {});
    return el;
  }

  function tiles(app, columns) {
    const n = app.numbers;
    if (!n) return null;
    const shown = (columns || []).filter((c) => n.cells[c.id] && n.cells[c.id].state === "ok");
    if (!shown.length) return h("p", { class: "muted", text: n.state === "unreadable" ? "Its numbers could not be read today." : "No numbers yet." });
    return h("section", { class: "ntiles", "aria-label": "Numbers" }, shown.map((c) => {
      const cell = n.cells[c.id];
      return h("a", { class: "ntile", href: `#/app/${app.id}/number/${c.id}` }, h("span", { class: "nname", text: c.name }), h("span", { class: "nbig", text: figure(cell.value, digitsOf(c)) }),
        h("span", { class: "nsub", text: changeWords(cell, c) || spanWords(cell, c) }), cell.late ? h("span", { class: "warn small", text: `As of ${dayName(cell.through)}` }) : null);
    }));
  }

  /* One of an app's number pages. The place is filled when both files arrive. */
  function page(app, part, id, when) {
    const el = h("div", { class: "npage" }, h("p", { class: "muted", text: "Loading its numbers." }));
    if (!app.numbers || !app.numbers.detail) { el.replaceChildren(h("p", { class: "muted", text: "No numbers yet." })); return el; }
    const draw = ({ doc, series }) => {
      const redraw = (focus) => { draw({ doc, series }); const b = focus && [...el.querySelectorAll(".nranges button")].find((x) => x.getAttribute("aria-pressed") === "true"); if (b) b.focus(); };
      const old = doc.state === "unreadable" ? h("p", { class: "warn", text: "Its newest numbers could not be read. These are the last ones that were." }) : null;
      if (part === "number") {
        const s = doc.series.find((x) => x.id === id);
        el.replaceChildren(...[old, s ? numberPage(app, s, series[id], redraw) : h("p", { class: "muted", text: "No number has that name." })].filter(Boolean));
        return;
      }
      if (part === "crash") {
        const c = (doc.crashes || []).find((x) => x.id === id);
        el.replaceChildren(...[old, c ? crashPage(app, c) : h("p", { class: "muted", text: "That crash is no longer reported." })].filter(Boolean));
        return;
      }
      if (part === "sources") { el.replaceChildren(h("h2", { text: "Sources" }), sourceList({ sources: doc.sources || [] }, when)); return; }
      const list = doc.series.filter((s) => s.group === part), splits = (doc.tables || []).filter((t) => t.group === part);
      const group = groupsOf(doc).find((g) => g.id === part);
      if (!group) { el.replaceChildren(h("p", { class: "muted", text: "Nothing here yet." })); return; }
      el.replaceChildren(...[h("h2", { text: group.name }), old,
        part === "stability" && (doc.rates || []).length ? h("ul", { class: "nlist" }, doc.rates.map((r) => h("li", {}, h("strong", { text: `${figure(r.percent, 2)}%` }), ` ${r.name}${r.days ? `, over ${r.days} days` : ""}`))) : null,
        part === "stability" ? figureList(doc.figures || []) : null,
        part === "downloads" ? listingBlock(app, doc.listing, doc.series) : null,
        list.length ? rangePicker(redraw) : null,
        list.length ? h("div", { class: "nblocks" }, list.map((s) => block(app, s, series[s.id]))) : null,
        splits.length ? h("div", { class: "nsplits" }, splits.map(table)) : null,
        ...(part === "stability" ? [crashList(app, doc.crashes || []), versionList(doc.roku_versions || [])] : []),
        ...(part === "search" ? [movedTables(doc.searches), sitemapTable(doc.sitemaps || []), notIndexed(doc.not_indexed || [])] : []),
        ...(part === "program" ? programBlock(doc.program, doc.posts || []) : []),
        part === "stores" ? storeTable(doc.stores || []) : null,
        part === "workflows" ? workflowList(doc.workflows || []) : null,
        ...(part === "reviews" ? [saidList("What folks asked for", doc.asks || []), saidList("Praise", doc.loves || []), reviewList(doc.reviews || [])] : []),
        ...(part === "social" ? [mentionList(doc.mentions || []), issueList(doc.issues || [])] : [])].filter(Boolean));
    };
    load(app.id).then((got) => {
      try { draw(got); } catch (e) { console.error(e); el.replaceChildren(h("div", { class: "banner err", text: "A bug in numbers.js, not a data problem." })); }
    }, (e) => el.replaceChildren(h("div", { class: "banner err", text: `Its numbers could not be loaded: ${e.message}.` })));
    return el;
  }

  return { fleetNumbers, nav, tiles, signals, page };
}

if (typeof module !== "undefined") module.exports = { changeWords, spanWords, cellWords, numbersTable, pointsOf, roundTop, linePath, groupsOf, cadence, share };
else globalThis.FleetNumbers = numbersPage;
