// docs.html is the Zoom documentation page's source; the Worker serves it from
// docs-page.js (a string), so it runs under node's tests and wrangler alike.
// Run after editing docs.html: node tools/zoom-host/build-docs.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync(new URL('./docs.html', import.meta.url), 'utf8');
writeFileSync(new URL('./docs-page.js', import.meta.url), '// Built from docs.html by build-docs.mjs. Do not edit.\nexport default ' + JSON.stringify(html) + ';\n');
