// One call to GitHub as the App. A request that never gets an answer comes
// back as status 599 with the reason, so a caller that has already claimed a
// message puts it back, instead of stopping halfway with it marked sent.
// Tested in tools/test/github-caller.test.mjs.
export function githubCaller(token, agent, send = fetch) {
  return async (method, path, body) => {
    try {
      const res = await send('https://api.github.com' + path, {
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': agent, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, body: res.status === 204 ? null : await res.json().catch(() => null) };
    } catch (err) {
      return { status: 599, body: { message: String((err && err.message) || err) } };
    }
  };
}
