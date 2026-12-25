#!/bin/bash
# The only way an agent or the owner touches a secret value (.claude/skills/secrets-without-bookkeeping).
# Fixed recipes and fixed names only, so an exact permission rule can allow it. A value is never
# echoed, never put on a command line, and never written to a file: it moves from where it is made or
# kept (openssl, a downloaded file, the login Keychain) through a pipe into the one place that uses it
# (a Worker secret, a GitHub Actions secret, the Keychain). Names come from tools/app_config.py
# (GITHUB_REPO, SECRETS_NAME, WORKER_DIR, WORKER_NAME).
#
#   tools/secrets.sh list                         names only, from all three stores
#   tools/secrets.sh gen SESSION_SECRET           a new random Worker secret
#   tools/secrets.sh put-file NAME FILE           a downloaded key into the Worker, then the file is deleted
#                                                 (NAME: APPLE_PRIVATE_KEY; extend FILE_NAMES for your own)
#   tools/secrets.sh keychain-import-asc [P8] [ISSUER_ID] [--delete]
#                                                 the ASC API key into the Keychain (<name>:ASC_KEY_P8 as
#                                                 base64, <name>:ASC_KEY_ID from the file name,
#                                                 <name>:ASC_ISSUER_ID); --delete removes the .p8 once the
#                                                 Keychain copy is checked byte for byte (the owner approves it)
#   tools/secrets.sh renew-signing                mint new CI distribution AND Mac installer certificates
#                                                 (they share APPLE_P12_PASSWORD) and set the four GitHub secrets
#   tools/secrets.sh keychain-import-store-reports VENDOR_NUMBER PLAY_BUCKET P8_FILE|KEY_ID
#                                                 the store report settings into the team's Keychain items, once
#                                                 per team: the Apple vendor number, the Play reports bucket
#                                                 (or - for none), and the Sales and Reports key (an AuthKey_*.p8,
#                                                 or the id of one kept as keyfile:asc-key-<id>)
#   tools/secrets.sh set-store-reports [owner/repo]
#                                                 those settings into a repository's GitHub secrets, so its Pulse
#                                                 reads App Store downloads and Play installs. Only a repository of
#                                                 the signed-in GitHub account; default: GITHUB_REPO
#
# The team account is SECRETS_TEAM_ACCOUNT, else SHARED_ASC_KEYCHAIN_ACCOUNT in tools/app_config.py,
# else SECRETS_NAME.
#
# Anything else is refused before any command runs.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cfg() { (cd "$ROOT/tools" && python3 -c "import app_config; print(app_config.$1)"); }
REPO="$(cfg GITHUB_REPO)"
KC_ACCOUNT="$(cfg SECRETS_NAME)"
KC_PREFIX="$KC_ACCOUNT:"
WORKER_DIR="$(cfg WORKER_DIR)"
WORKER_NAME="$(cfg WORKER_NAME)"
# The store report recipes can name their repository, so only the others need GITHUB_REPO.
case "${1:-}" in
  keychain-import-store-reports|set-store-reports) ;;
  *) [ -n "$REPO" ] || { echo "secrets.sh: set GITHUB_REPO in tools/app_config.py" >&2; exit 2; } ;;
esac
TEAM_ACCOUNT="${SECRETS_TEAM_ACCOUNT:-$( (cd "$ROOT/tools" && python3 -c 'import app_config; print(getattr(app_config, "SHARED_ASC_KEYCHAIN_ACCOUNT", ""))') )}"
TEAM_ACCOUNT="${TEAM_ACCOUNT:-$KC_ACCOUNT}"
GEN_NAMES=(SESSION_SECRET)
FILE_NAMES=(APPLE_PRIVATE_KEY)

die() { echo "secrets.sh: $*" >&2; exit 2; }
in_list() { local x=$1; shift; local n; for n in "$@"; do [ "$n" = "$x" ] && return 0; done; return 1; }
wrangler() {
  [ -n "$WORKER_NAME" ] || die "this app has no Worker (WORKER_NAME is empty in tools/app_config.py)"
  (cd "$ROOT/$WORKER_DIR" && npx --no-install wrangler "$@")
}

# Prints a Keychain value to stdout: call it only inside a pipe or $(...), never bare.
kc_get() { security find-generic-password -a "$KC_ACCOUNT" -s "$KC_PREFIX$1" -w; }

# Stores stdin as a Keychain value through `security -i`, which reads the command
# on stdin, so the value is never on a command line (ps). One token, no spaces.
kc_put() {
  local v
  IFS= read -r v || true
  [[ "$v" =~ ^[A-Za-z0-9+/=_.-]+$ ]] || die "refusing to store $1: not a single token"
  printf 'add-generic-password -U -a %s -s %s -w %s\n' "$KC_ACCOUNT" "$KC_PREFIX$1" "$v" | security -i >/dev/null
}

b64() { base64 < "$1" | tr -d '\n'; }

# The team's items are chunked, as tools/asc_key.py reads them: NAME holds the count, NAME.0 ... the
# base64 pieces. Prints the base64: call it only inside a pipe or $(...), never bare.
chunks_get() {  # account service
  local n i part out=""
  n="$(security find-generic-password -a "$1" -s "$2" -w 2>/dev/null)" || return 1
  [[ "$n" =~ ^[0-9]+$ ]] || return 1
  for ((i = 0; i < n; i++)); do
    part="$(security find-generic-password -a "$1" -s "$2.$i" -w 2>/dev/null)" || return 1
    out+="$part"
  done
  printf '%s' "$out"
}

team_get() { chunks_get "$TEAM_ACCOUNT" "$TEAM_ACCOUNT:$1"; }

team_put() {  # NAME, base64 on stdin
  local v n=0
  IFS= read -r v || true
  [[ "$v" =~ ^[A-Za-z0-9+/=]+$ ]] || die "refusing to store $1: empty or not base64"
  while [ -n "$v" ]; do
    printf 'add-generic-password -U -a %s -s %s -w %s\n' "$TEAM_ACCOUNT" "$TEAM_ACCOUNT:$1.$n" "${v:0:2000}" | security -i >/dev/null
    v="${v:2000}"
    n=$((n + 1))
  done
  printf 'add-generic-password -U -a %s -s %s -w %s\n' "$TEAM_ACCOUNT" "$TEAM_ACCOUNT:$1" "$n" | security -i >/dev/null
}

text_b64() { printf '%s' "$1" | base64 | tr -d '\n'; }

recipe="${1:-}"
[ $# -gt 0 ] && shift

case "$recipe" in
  list)
    [ $# -eq 0 ] || die "list takes no arguments"
    echo "GitHub Actions ($REPO):"
    gh secret list --repo "$REPO" --json name --jq '.[].name' | sed 's/^/  /'
    echo "Cloudflare Worker ($WORKER_NAME):"
    if [ -n "$WORKER_NAME" ]; then wrangler secret list --format json | python3 -c 'import json,sys; [print("  " + s["name"]) for s in json.load(sys.stdin)]'; fi
    echo "login Keychain ($KC_PREFIX*):"
    security dump-keychain 2>/dev/null | sed -n "s/.*\"svce\"<blob>=\"$KC_PREFIX\([A-Za-z0-9_]*\)\".*/  \1/p" | sort -u
    ;;

  gen)
    [ $# -eq 1 ] || die "gen takes one name"
    in_list "$1" "${GEN_NAMES[@]}" || die "gen makes only: ${GEN_NAMES[*]}"
    openssl rand -base64 48 | tr -d '\n' | wrangler secret put "$1" >/dev/null
    echo "$1: a new value is set on the Worker (not shown)"
    ;;

  put-file)
    [ $# -eq 2 ] || die "put-file takes a name and a file"
    in_list "$1" "${FILE_NAMES[@]}" || die "put-file takes only: ${FILE_NAMES[*]}"
    [ -f "$2" ] && [ ! -L "$2" ] || die "not a regular file: $2"
    wrangler secret put "$1" < "$2" >/dev/null
    rm -f -- "$2"
    echo "$1: set on the Worker from the file, and the file is deleted"
    ;;

  keychain-import-asc)
    delete=0 p8="" issuer=""
    for a in "$@"; do
      case "$a" in
        --delete) delete=1 ;;
        *.p8) p8="$a" ;;
        *) [[ "$a" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]] || die "not an issuer id or a .p8: an argument"
           issuer="$a" ;;
      esac
    done
    if [ -z "$p8" ]; then
      shopt -s nullglob
      found=("$HOME"/.appstoreconnect/private_keys/AuthKey_*.p8)
      [ ${#found[@]} -eq 1 ] || die "found ${#found[@]} AuthKey_*.p8 files; name the one to import"
      p8="${found[0]}"
    fi
    [ -f "$p8" ] && [ ! -L "$p8" ] || die "not a regular file: $p8"
    kid="$(basename "$p8")"
    [[ "$kid" =~ ^AuthKey_([A-Z0-9]{10})\.p8$ ]] || die "the file is not named AuthKey_<KEYID>.p8"
    kid="${BASH_REMATCH[1]}"
    b64 "$p8" | kc_put ASC_KEY_P8
    printf '%s\n' "$kid" | kc_put ASC_KEY_ID
    [ -n "$issuer" ] && printf '%s\n' "$issuer" | kc_put ASC_ISSUER_ID
    cmp -s <(kc_get ASC_KEY_P8 | tr -d '\n') <(b64 "$p8") || die "the Keychain copy does not match the file; the file is kept"
    echo "ASC_KEY_P8 and ASC_KEY_ID are in the Keychain${issuer:+, and ASC_ISSUER_ID}"
    if [ "$delete" = 1 ]; then rm -f -- "$p8"; echo "the .p8 file is deleted"; else echo "the .p8 file is kept (--delete removes it)"; fi
    ;;

  renew-signing)
    [ $# -eq 0 ] || die "renew-signing takes no arguments: both certificates share one password"
    dir="$(mktemp -d)"
    trap 'rm -rf "$dir"' EXIT
    pw="$(openssl rand -hex 24)"
    for kind in distribution mac_installer; do
      (cd "$dir" && ASC_KEY_P8="$(kc_get ASC_KEY_P8)" ASC_KEY_ID="$(kc_get ASC_KEY_ID)" ASC_ISSUER_ID="$(kc_get ASC_ISSUER_ID)" \
        P12_PASSWORD="$pw" python3 "$ROOT/tools/ci_make_signing_p12.py" "$kind" "$dir/$kind.p12" - > "$dir/$kind.out")
    done
    read -r dist_id _ < "$dir/distribution.out"
    b64 "$dir/distribution.p12" | gh secret set APPLE_DIST_P12 --repo "$REPO"
    b64 "$dir/mac_installer.p12" | gh secret set APPLE_INSTALLER_P12 --repo "$REPO"
    printf '%s' "$pw" | gh secret set APPLE_P12_PASSWORD --repo "$REPO"
    printf '%s' "$dist_id" | gh secret set APPLE_DIST_CERT_ID --repo "$REPO"
    echo "APPLE_DIST_P12, APPLE_INSTALLER_P12, APPLE_P12_PASSWORD and APPLE_DIST_CERT_ID are set; prune old certificates with tools/asc_prune_certs.py"
    ;;

  keychain-import-store-reports)
    [ $# -eq 3 ] || die "keychain-import-store-reports takes a vendor number, a Play bucket (or -), and a .p8 or its key id"
    vendor="$1" bucket="$2" key="$3"
    [[ "$vendor" =~ ^[0-9]{6,12}$ ]] || die "not a vendor number"
    [[ "$bucket" = - || "$bucket" =~ ^pubsite_prod_(rev_)?[0-9]+$ ]] || die "not a Play reports bucket (pubsite_prod_...)"
    if [[ "$key" =~ ^[A-Z0-9]{10}$ ]]; then
      kid="$key"
      p8="$(chunks_get keyfiles "keyfile:asc-key-$kid")" || die "no keyfile:asc-key-$kid in the Keychain"
    else
      [ -f "$key" ] && [ ! -L "$key" ] || die "not a regular file: $key"
      [[ "$(basename "$key")" =~ ^AuthKey_([A-Z0-9]{10})\.p8$ ]] || die "the file is not named AuthKey_<KEYID>.p8"
      kid="${BASH_REMATCH[1]}"
      p8="$(b64 "$key")"
    fi
    [[ "$(printf '%s' "$p8" | base64 -d)" == -----BEGIN* ]] || die "that is not a private key"
    printf '%s\n' "$p8" | team_put ASC_REPORTS_KEY_P8
    text_b64 "$kid" | team_put ASC_REPORTS_KEY_ID
    text_b64 "$vendor" | team_put ASC_VENDOR_NUMBER
    [ "$bucket" = - ] || text_b64 "$bucket" | team_put PLAY_REPORTS_BUCKET
    [ "$(team_get ASC_REPORTS_KEY_P8)" = "$p8" ] || die "the Keychain copy does not match"
    echo "the store report settings are in the Keychain under $TEAM_ACCOUNT"
    ;;

  set-store-reports)
    [ $# -le 1 ] || die "set-store-reports takes at most one repository"
    target="${1:-$REPO}"
    [[ "$target" =~ ^[A-Za-z0-9-]+/[A-Za-z0-9_.-]+$ ]] || die "name a repository as owner/name"
    login="$(gh api user --jq .login)"
    [ -n "$login" ] && [ "${target%%/*}" = "$login" ] || die "only a repository of the signed-in account"
    vendor="$(team_get ASC_VENDOR_NUMBER)" && kid="$(team_get ASC_REPORTS_KEY_ID)" && p8="$(team_get ASC_REPORTS_KEY_P8)" \
      || die "no store report settings under $TEAM_ACCOUNT: run keychain-import-store-reports first"
    printf '%s' "$vendor" | base64 -d | gh secret set ASC_VENDOR_NUMBER --repo "$target"
    printf '%s' "$kid" | base64 -d | gh secret set ASC_REPORTS_KEY_ID --repo "$target"
    printf '%s' "$p8" | gh secret set ASC_REPORTS_KEY_P8 --repo "$target"
    set_names="ASC_VENDOR_NUMBER, ASC_REPORTS_KEY_ID, ASC_REPORTS_KEY_P8"
    if bucket="$(team_get PLAY_REPORTS_BUCKET)"; then
      printf '%s' "$bucket" | base64 -d | gh secret set PLAY_REPORTS_BUCKET --repo "$target"
      set_names="$set_names, PLAY_REPORTS_BUCKET"
    fi
    echo "$target: $set_names are set (not shown)"
    ;;

  *)
    die "unknown recipe; one of: list, gen, put-file, keychain-import-asc, renew-signing, keychain-import-store-reports, set-store-reports"
    ;;
esac
