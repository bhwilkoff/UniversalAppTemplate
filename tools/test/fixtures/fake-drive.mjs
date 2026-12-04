// A fake Google Drive behind `fetch`, for MyDrive's real request code: one
// file with a revision history, the v3 calls MyDrive.save makes, and a hook
// that lets a second writer slip in between a save's check and its write.
import { createHash } from 'node:crypto';

const clone = x => structuredClone(x);

export function fakeDrive(start, { id = 'f1', downloadNeedsKeep = true, me = { displayName: 'Ben', me: true } } = {}) {
  let n = 1;
  const d = {
    id,
    revs: [{ id: 'r1', file: clone(start), keep: false, by: { displayName: 'Ada' } }],
    calls: [],
    saves: [],          // files our client wrote, in order
    created: [],        // files our client made anew
    copies: [],         // copies our client made: { from, file, name }
    patches: 0,
    failRead: false,
    // Called before each of our client's writes lands; a test writes there
    // as someone else to slip in between the check and the write.
    beforeWrite: null,
    get file() { return clone(d.revs.at(-1).file); },
    get head() { return d.revs.at(-1); },
    rev(rid) { return d.revs.find(r => r.id === rid); },
    // Someone else (the panel, a co-editor) writes the file.
    write(file, by = { displayName: 'Ada' }) { n += 1; d.revs.push({ id: 'r' + n, file: clone(file), keep: false, by }); return 'r' + n; },
    fetch: async (url, init = {}) => {
      const method = init.method || 'GET', u = new URL(url), path = u.pathname, q = u.searchParams;
      d.calls.push({ method, url, path, q, body: init.body });
      const ok = body => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
      const no = (status, message) => ({ ok: false, status, text: async () => JSON.stringify({ error: { message } }) });
      let m;
      if ((m = path.match(/^\/drive\/v3\/files\/([^/]+)\/revisions\/([^/]+)$/))) {
        const r = d.rev(decodeURIComponent(m[2]));
        if (!r) return no(404, 'Revision not found');
        if (method === 'PATCH') { r.keep = !!JSON.parse(init.body).keepForever; return ok({ id: r.id }); }
        if (downloadNeedsKeep && !r.keep) return no(403, 'Only revisions kept forever can be downloaded');
        return ok(clone(r.file));
      }
      if ((m = path.match(/^\/drive\/v3\/files\/([^/]+)\/revisions$/))) return ok({ revisions: d.revs.map(r => ({ id: r.id, keepForever: !!r.keep, lastModifyingUser: r.by })) });
      if ((m = path.match(/^\/drive\/v3\/files\/([^/]+)$/)) && method === 'GET') {
        if (q.get('alt') === 'media') return d.failRead ? no(500, 'Drive is unreachable') : ok(d.file);
        const h = d.head;
        return ok({ headRevisionId: h.id, md5Checksum: createHash('md5').update(JSON.stringify(h.file)).digest('hex'), lastModifyingUser: h.by });
      }
      if (path === '/drive/v3/files' && method === 'GET') return ok({ files: [{ id: 'folder1' }] });
      if ((m = path.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/)) && method === 'PATCH') {
        d.patches += 1;
        if (d.beforeWrite) await d.beforeWrite(d.patches);
        const body = q.get('uploadType') === 'multipart' ? init.body.split('\r\n\r\n')[2].split('\r\n--')[0] : init.body;
        const file = JSON.parse(body);
        n += 1;
        d.revs.push({ id: 'r' + n, file, keep: q.get('keepRevisionForever') === 'true', by: me });
        d.saves.push(clone(file));
        return ok({ id: decodeURIComponent(m[1]), headRevisionId: 'r' + n, md5Checksum: createHash('md5').update(body).digest('hex') });
      }
      if ((m = path.match(/^\/drive\/v3\/files\/([^/]+)\/copy$/)) && method === 'POST') {
        const name = (init.body && JSON.parse(init.body).name) || 'Copy of the session';
        d.copies.push({ from: decodeURIComponent(m[1]), file: d.file, name });
        return ok({ id: 'copy' + d.copies.length, name });
      }
      if (path === '/upload/drive/v3/files' && method === 'POST') { d.created.push(init.body); return ok({ id: 'new' }); }
      return no(400, 'The fake Drive does not know ' + method + ' ' + path);
    }
  };
  return d;
}
