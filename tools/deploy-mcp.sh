#!/bin/sh
# Deploy the mcp Edge Function with the site's own week, schedule,
# live-session, and commits helpers beside it, so the server and the site
# share one copy of that logic. The token is Ben's Supabase access token, kept in
# the login Keychain (tools/hs-key.sh), never in this repository.
#
# The Supabase CLI's deploy timed out or failed with TransportError on
# December 3, 2026, so this posts the files to the Management API's deploy
# endpoint itself; the token is read from the Keychain inside Python and never
# appears on a command line.
set -e
cd "$(dirname "$0")/.."
python3 - <<'EOF'
import json, os, subprocess, uuid, urllib.request, urllib.error
tok = subprocess.run(['tools/hs-key.sh', 'get', 'supabase-token'], capture_output=True, text=True, check=True).stdout.strip()
files = {
    'index.ts': 'supabase/functions/mcp/index.ts',
    'shape.js': 'supabase/functions/mcp/shape.js',
    'cohort-lib.js': 'assets/cohort-lib.js',
    'teach-lib.js': 'assets/teach-lib.js',
    'live-lib.js': 'assets/live-lib.js',
    'followup-lib.js': 'assets/followup-lib.js',
}
b = uuid.uuid4().hex
meta = {'entrypoint_path': 'index.ts', 'name': 'mcp', 'verify_jwt': False}
parts = [f'--{b}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n{json.dumps(meta)}\r\n'.encode()]
for name, path in files.items():
    parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: application/javascript\r\n\r\n'.encode() + open(path, 'rb').read() + b'\r\n')
parts.append(f'--{b}--\r\n'.encode())
req = urllib.request.Request(
    'https://api.supabase.com/v1/projects/bifrieqzkihuxfzttgvd/functions/deploy?slug=mcp',
    data=b''.join(parts), method='POST',
    headers={'Authorization': 'Bearer ' + tok, 'Content-Type': 'multipart/form-data; boundary=' + b, 'User-Agent': 'humanshaped-deploy'})
try:
    with urllib.request.urlopen(req, timeout=180) as r:
        d = json.load(r)
        print('deployed', d.get('slug'), 'version', d.get('version'), d.get('status'))
except urllib.error.HTTPError as e:
    raise SystemExit('deploy refused: %s %s' % (e.code, e.read()[:400]))
EOF
