// The functions that run with the service-role key and no platform sign-in
// check turn away a caller who shows nothing, before touching anything.
// Run by tools/check-functions.sh, from a copy with the helpers beside each.
let handler: (req: Request) => Promise<Response>;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: typeof handler) => { handler = h; };

for (const name of ['notices', 'setup-queue', 'reminders', 'watch']) {
  Deno.test(`${name} refuses a caller with nothing to show`, async () => {
    await import(`./functions/${name}/index.ts`);
    for (const headers of [{}, { authorization: 'Bearer nonsense', 'x-reminders-key': 'guess', 'x-notices-secret': 'guess', 'x-setup-secret': 'guess' }]) {
      const res = await handler(new Request('https://example.org', { method: 'POST', headers: headers as HeadersInit, body: '{}' }));
      if (res.status !== 401) throw new Error(`answered ${res.status}`);
      await res.body?.cancel();
    }
  });
}
