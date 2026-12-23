#!/usr/bin/env python3
"""
A backup in the watch function's shape restores into a fresh database.

MEASURES (function): every public table and account exported from one database is the same in another after tools/restore.py
IF RED (1): fix tools/restore.py for the column or table it names before trusting any weekly backup
SEEN RED: tools/restore.py: `"insert into auth.users` -> a restore that skips accounts

Needs pgserver and psycopg2-binary. Made-up data only.
Run: python3 tools/test_restore.py   (exit 0 = pass)
"""
import json
import sys
import tempfile
import uuid
from pathlib import Path

import pgserver
import psycopg2

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "supabase" / "tests")]
from restore import restore  # noqa: E402
import test_policies as T  # noqa: E402


def fresh(server, name):
    admin = psycopg2.connect(server.get_uri())
    admin.autocommit = True
    admin.cursor().execute(f"create database {name}")
    admin.close()
    conn = psycopg2.connect(server.get_uri(database=name))
    conn.autocommit = True
    cur = conn.cursor()
    roles = T.AUTH_STUB
    if name != "source":  # roles belong to the whole server, so make them once
        roles = "\n".join(l for l in roles.splitlines() if not l.startswith("create role"))
    for sql in (roles, T.REALTIME_STUB, T.STORAGE_STUB, T.CRON_STUB):
        cur.execute(sql)
    cur.execute("alter table auth.users add column created_at timestamptz default now()")
    for path in sorted((ROOT / "supabase" / "migrations").glob("*.sql")):
        cur.execute(path.read_text().replace("create extension if not exists pg_cron;", "").replace("create extension if not exists pg_net;", ""))
    return conn


def export(cur):
    cur.execute("select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1")
    out = {}
    for (table,) in cur.fetchall():
        cur.execute(f'select coalesce(json_agg(t order by t::text), \'[]\') from public."{table}" t')
        out[table] = cur.fetchone()[0]
    cur.execute("select coalesce(json_agg(t order by t.id), '[]') from (select id, email, created_at from auth.users) t")
    out["auth.users"] = cur.fetchone()[0]
    return out


def main():
    server = pgserver.get_server(tempfile.mkdtemp(), cleanup_mode="delete")
    source = fresh(server, "source").cursor()
    uid = str(uuid.uuid4())
    source.execute("insert into auth.users (id, email, raw_user_meta_data) values (%s, 'made@example.org', %s)",
                   (uid, json.dumps({"user_name": "made-up", "provider_id": "1"})))
    source.execute("insert into public.teachers (user_id) values (%s) on conflict do nothing", (uid,))
    source.execute("insert into public.cohorts (slug, title, created_by, status) values ('made-up', 'Made up', %s, 'open') returning id", (uid,))
    cohort = source.fetchone()[0]
    source.execute("insert into public.sessions (cohort_id, number, title, starts_at) values (%s, 1, 'One', now())", (cohort,))
    source.execute("insert into public.cleanup_jobs (kind, payload) values ('files', '{}'), ('files', '{}')")
    before = export(source)

    target = fresh(server, "target")
    target.autocommit = False
    cur = target.cursor()
    restore(cur, before)
    target.commit()
    after = export(cur)
    cur.execute("insert into public.cleanup_jobs (kind, payload) values ('files', '{}') returning id")
    numbered = cur.fetchone()[0] > max(j["id"] for j in before["cleanup_jobs"])
    if not numbered:
        print("a new row reuses a restored row's number")
    for dump in (before, after):
        for user in dump["auth.users"]:
            user.pop("created_at")
    wrong = sorted(t for t in set(before) | set(after) if before.get(t) != after.get(t))
    print("differs after restore: " + ", ".join(wrong) if wrong else f"{len(before)} tables restored")
    return 1 if wrong or not numbered else 0


if __name__ == "__main__":
    sys.exit(main())
