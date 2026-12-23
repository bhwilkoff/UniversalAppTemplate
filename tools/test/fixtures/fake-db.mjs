// The little of supabase-js a server job uses, over plain arrays.
export function fakeDb(tables) {
  const db = {
    tables,
    from(name) {
      const tests = [];
      let change = null, take = Infinity;
      const q = {
        select: () => q,
        order: () => q,
        limit: (n) => { take = n; return q; },
        eq: (k, v) => { tests.push((r) => r[k] === v); return q; },
        neq: (k, v) => { tests.push((r) => r[k] !== v); return q; },
        in: (k, v) => { tests.push((r) => v.includes(r[k])); return q; },
        is: (k, v) => { tests.push((r) => (r[k] ?? null) === v); return q; },
        lt: (k, v) => { tests.push((r) => r[k] < v); return q; },
        lte: (k, v) => { tests.push((r) => r[k] <= v); return q; },
        update: (v) => { change = v; return q; },
        then(ok, no) {
          const rows = (tables[name] || []).filter((r) => tests.every((t) => t(r))).slice(0, take);
          if (change) rows.forEach((r) => Object.assign(r, change));
          return Promise.resolve({ data: rows.map((r) => ({ ...r })), error: null }).then(ok, no);
        },
      };
      return q;
    },
  };
  return db;
}
