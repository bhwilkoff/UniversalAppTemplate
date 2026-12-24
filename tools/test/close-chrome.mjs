// Closes a test's Chrome and lets the test file end. On a Mac, Chrome can start
// Google's updater, which keeps Chrome's error pipe open after Chrome is gone.
// Playwright's close waits for that pipe, and so does Node, so one test file
// could hold every commit for good (seen December 24, 2026).
export async function closeChrome(browser, wait = 5000) {
  if (!browser) return;
  let timer; const late = new Promise((r) => { timer = setTimeout(r, wait); });
  await Promise.race([browser.close(), late]); clearTimeout(timer);
  // Only fires when something is still holding the process open.
  setTimeout(() => process.exit(), 3000).unref();
}
