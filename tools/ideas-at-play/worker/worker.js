// Ideas at Play's models, kept current on its own (Ben, December 3, 2026:
// "Daily is probably fine, but I don't want to have to keep asking about
// updating the database"). The same reading as tools/ideas-at-play/catalog.py,
// done here on a timer: the home page's list, then each model's own page for
// its title, author (its "Cite this"), newest version, description, and
// CC BY 4.0 licence. A free Worker may make 50 requests a run, so each run
// reads the fifteen models read longest ago; ten runs a day cover them all.
//
//   GET /catalog            the list, shaped like assets/ideas-at-play.json
//   GET /copy/<slug>?v=N    a shareable model's own file at that version (the
//                           stage adds its bridge), cached for a day
// Nothing about the people who use it is kept or seen here.
const SITE = 'https://ideasatplay.org';
const SANDBOX = /https:\/\/ideasatplay-sandbox\.vercel\.app\/a\/([a-z0-9]{10,40})/;
const SLUG = /^[a-z0-9-]{1,140}-[0-9a-f]{6}$/;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; human-shaped-catalog/1.0)' };
const PER_RUN = 15;
const CORS = { 'Access-Control-Allow-Origin': '*' };

function unescape(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    e = e.toLowerCase();
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1));
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e];
  });
}
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function get(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.text();
}
function shareable(body) { return body.includes('window.artifact') && body.includes('getState') && body.includes('setState') && body.length < 600000; }

async function one(slug) {
  const s = unescape(await get(SITE + '/artifacts/' + slug));
  let title = (s.match(/<title>([\s\S]*?)<\/title>/) || [])[1];
  title = title ? title.replace(' · Ideas at Play', '').trim() : null;
  const vs = [...s.matchAll(new RegExp('/play/' + escRe(slug) + '\\?v=(\\d+)', 'g'))].map(m => +m[1]);
  const desc = (s.match(/og:description" content="([^"]*)"/) || [])[1];
  const author = title ? s.match(new RegExp('([A-Z][^<>"\\\\(){}]{1,80}?) \\((20\\d\\d)\\)\\. ' + escRe(title.slice(0, 25)))) : null;
  if (!(title && vs.length && s.includes('creativecommons.org/licenses/by/4.0'))) return null;
  const v = Math.max(...vs);
  let share = false;
  try {
    const sb = (await get(SITE + '/play/' + slug + '?v=' + v)).match(SANDBOX);
    if (sb) share = shareable(await get('https://ideasatplay-sandbox.vercel.app/a/' + sb[1]));
  } catch (e) { share = false; }
  return { slug, title, v, share, author: author ? author[1] : null, year: author ? +author[2] : null, about: desc ? desc.trim().slice(0, 300) : null };
}

export async function refresh(env) {
  const state = (await env.IDEAS.get('state', 'json')) || { models: {}, read: null };
  const home = await get(SITE + '/');
  const listed = [...new Set([...home.matchAll(/\/artifacts\/([a-z0-9-]+-[0-9a-f]{6})\b/g)].map(m => m[1]))];
  if (listed.length < 10) return; // a home page that lost its list is not news
  for (const slug of Object.keys(state.models)) if (!listed.includes(slug)) delete state.models[slug];
  // A model that will not load waits longer each time, so it cannot hold a
  // place in every run.
  const due = listed.filter(slug => !((state.models[slug] || {}).next > Date.now()));
  const order = due.sort((a, b) => ((state.models[a] || {}).checked || 0) - ((state.models[b] || {}).checked || 0));
  for (const slug of order.slice(0, PER_RUN)) {
    const was = state.models[slug];
    try {
      const m = await one(slug);
      if (m) state.models[slug] = Object.assign(m, { checked: Date.now() });
      else if (was) was.checked = Date.now(); else state.models[slug] = { slug, skip: true, checked: Date.now() };
    } catch (e) {
      // Ideas at Play did not answer for this one: keep what we had, and try
      // again after two hours, doubling, up to a week.
      const kept = was || (state.models[slug] = { slug, skip: true });
      kept.fails = (kept.fails || 0) + 1;
      kept.checked = Date.now();
      kept.next = Date.now() + Math.min(2 * 3600e3 * 2 ** (kept.fails - 1), 7 * 86400e3);
      kept.why = String(e && e.message || e).slice(0, 200);
      console.log('[ideas] ' + slug + ' failed ' + kept.fails + ': ' + kept.why);
    }
  }
  state.read = new Date().toISOString().slice(0, 10);
  await env.IDEAS.put('state', JSON.stringify(state));
}

function catalog(state, origin) {
  const models = Object.values(state.models).filter(m => m && !m.skip && m.title)
    .map(m => ({ slug: m.slug, title: m.title, v: m.v, copy: m.share ? origin + '/copy/' + m.slug + '?v=' + m.v : null, author: m.author, year: m.year, about: m.about }))
    .sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
  return { source: SITE, license: 'CC BY 4.0', read: state.read, models };
}

async function copy(req, env, slug, v) {
  const cache = caches.default, key = new Request(new URL(req.url).origin + '/copy/' + slug + '?v=' + v);
  const hit = await cache.match(key);
  if (hit) return hit;
  const state = (await env.IDEAS.get('state', 'json')) || { models: {} };
  const m = state.models[slug];
  if (!m || !m.share) return new Response('Not a model that can be shared', { status: 404, headers: CORS });
  const sb = (await get(SITE + '/play/' + slug + '?v=' + v)).match(SANDBOX);
  if (!sb) return new Response('Ideas at Play did not give this version', { status: 502, headers: CORS });
  const body = await get('https://ideasatplay-sandbox.vercel.app/a/' + sb[1]);
  if (!shareable(body)) return new Response('This version cannot be shared', { status: 404, headers: CORS });
  const res = new Response(body, { headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }, CORS) });
  await cache.put(key, res.clone());
  return res;
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(refresh(env)); },
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method !== 'GET') return new Response('GET only', { status: 405, headers: CORS });
    try {
      if (u.pathname === '/catalog') {
        const state = (await env.IDEAS.get('state', 'json')) || { models: {} };
        return new Response(JSON.stringify(catalog(state, u.origin)), { headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' }, CORS) });
      }
      const c = u.pathname.match(/^\/copy\/([a-z0-9-]+)$/), v = u.searchParams.get('v');
      if (c && SLUG.test(c[1]) && /^\d{1,4}$/.test(v || '')) return await copy(req, env, c[1], v);
    } catch (e) {
      return new Response('Ideas at Play could not be reached', { status: 502, headers: CORS });
    }
    return new Response('Not here', { status: 404, headers: CORS });
  }
};
