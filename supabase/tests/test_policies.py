#!/usr/bin/env python3
"""Prove the hub's row-level security does what DECISIONS.md says.

Runs the migrations against a throwaway local Postgres (the `pgserver`
package, no Docker), with a small stand-in for Supabase's auth schema,
then acts as different people and checks what each can see and do.

    python3.12 -m venv .venv && .venv/bin/pip install pgserver psycopg2-binary
    .venv/bin/python supabase/tests/test_policies.py
"""
import re
import sys
import tempfile
import json
import uuid
from pathlib import Path

import pgserver
import psycopg2

ROOT = Path(__file__).resolve().parents[1]

AUTH_STUB = """
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  -- What the auth server records for a GitHub sign-up. An anonymous one records '{}'.
  raw_app_meta_data jsonb not null default '{"provider": "github", "providers": ["github"]}'::jsonb
);
create table auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null,
  provider_id text,
  identity_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_sign_in_at timestamptz
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
"""

# Realtime Authorization reads the channel's name through realtime.topic()
# and checks rules on realtime.messages (supabase.com/docs/guides/realtime/
# authorization). This stands in for both, so the board's Realtime rules
# are tested like every other rule.
REALTIME_STUB = """
create schema realtime;
create table realtime.messages (
  id bigserial primary key,
  topic text not null,
  extension text not null,
  event text,
  payload jsonb,
  private boolean not null default true,
  inserted_at timestamptz not null default now()
);
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as $$
  select nullif(current_setting('realtime.topic', true), '')
$$;
grant usage on schema realtime to anon, authenticated;
grant select, insert on realtime.messages to authenticated;
grant usage on sequence realtime.messages_id_seq to authenticated;
grant execute on function realtime.topic() to anon, authenticated;
"""

# Supabase Storage keeps each file as a row of storage.objects, named by
# its path, and checks rules on that table (supabase.com/docs/guides/
# storage/security/access-control). This stands in for it, with the same
# storage.foldername(), so the board's file rules are tested too.
STORAGE_STUB = """
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now()
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant usage on schema storage to anon, authenticated;
grant select, insert, delete on storage.objects to authenticated;
grant execute on function storage.foldername(text) to anon, authenticated;
"""

# pg_cron's table and its two functions, so a migration that schedules a
# job runs here too. Nothing is ever run from it.
CRON_STUB = """
create schema cron;
create table cron.job (jobid bigserial primary key, jobname text, schedule text, command text);
create table cron.job_run_details (jobid bigint, end_time timestamptz);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid
$$;
create function cron.unschedule(j bigint) returns boolean language sql as $$
  with gone as (delete from cron.job where jobid = j returning 1) select exists (select 1 from gone)
$$;
"""

GRANTS = """
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
"""

results = []
last_rows = []


def check(name, ok):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name)


def main():
    tmp = tempfile.mkdtemp()
    server = pgserver.get_server(tmp, cleanup_mode="delete")
    conn = psycopg2.connect(server.get_uri())
    conn.autocommit = True
    su = conn.cursor()
    su.execute(AUTH_STUB)
    su.execute(REALTIME_STUB)
    su.execute(STORAGE_STUB)
    su.execute(CRON_STUB)
    for path in sorted((ROOT / "migrations").glob("*.sql")):
        # The scheduler's extensions exist on Supabase, not in this Postgres.
        su.execute(path.read_text().replace("create extension if not exists pg_cron;", "").replace("create extension if not exists pg_net;", ""))
    su.execute(GRANTS)

    people = {}
    for name in ["bhwilkoff", "bea", "cal", "dee"]:
        uid = str(uuid.uuid4())
        su.execute(
            "insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
            (uid, f'{{"user_name": "{name}", "provider_id": "{abs(hash(name)) % 10**8}", "avatar_url": "https://example.org/{name}.png"}}'),
        )
        people[name] = uid
    people["ben"] = people["bhwilkoff"]

    def as_agent(name):
        """The same person, through their own AI agent's OAuth token."""
        cur = as_user(name)
        cur.execute("select set_config('request.jwt.claims', %s, false)", ('{"client_id": "claude-test"}',))
        return cur

    def as_user(name):
        cur = conn.cursor()
        cur.execute("reset role")
        cur.execute("select set_config('request.jwt.claims', '', false)")
        if name is None:
            cur.execute("set role anon")
            cur.execute("select set_config('request.jwt.claim.sub', '', false)")
        else:
            cur.execute("set role authenticated")
            cur.execute("select set_config('request.jwt.claim.sub', %s, false)", (people[name],))
        return cur

    last_reason = ['']

    def attempt(cur, sql, args=()):
        try:
            cur.execute("savepoint s")
            cur.execute(sql, args)
            last_rows[:] = cur.fetchall() if cur.description else []
            cur.execute("release savepoint s")
            return True
        except psycopg2.Error as err:
            reason = (err.pgerror or str(err)).strip().splitlines()[0]
            last_reason[0] = reason
            print(f"     refused: {reason}")
            cur.execute("rollback to savepoint s")
            return False

    conn.autocommit = False

    su.execute("select github_login from public.profiles order by github_login")
    check("a profile is made from GitHub on first sign-in", [r[0] for r in su.fetchall()] == ["bea", "bhwilkoff", "cal", "dee"])
    su.execute("select count(*) from public.teachers")
    check("Ben becomes the first teacher on his first sign-in, and no one else does", su.fetchone()[0] == 1)

    ben = as_user("ben")
    ok = attempt(ben, "insert into public.cohorts (slug, title, created_by) values ('fall-2026', 'Fall 2026', %s) returning id", (people["ben"],))
    cohort = last_rows[0][0] if ok else None
    check("a teacher can create a cohort", ok)
    ben.execute("select count(*) from public.cohort_teachers where cohort_id = %s and user_id = %s", (cohort, people["ben"]))
    check("whoever creates a cohort teaches it", ben.fetchone()[0] == 1)
    bea = as_user("bea")
    check("a student cannot make themselves a cohort's teacher",
          not attempt(bea, "insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (cohort, people["bea"])))

    bea = as_user("bea")
    check("someone who is not a teacher cannot create a cohort",
          not attempt(bea, "insert into public.cohorts (slug, title, created_by) values ('nope', 'Nope', %s)", (people["bea"],)))

    anon = as_user(None)
    anon.execute("select count(*) from public.cohorts")
    check("a draft cohort is hidden from the public", anon.fetchone()[0] == 0)

    bea = as_user("bea")
    check("no one can join a draft cohort",
          not attempt(bea, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cohort, people["bea"])))

    ben = as_user("ben")
    ben.execute("update public.cohorts set status = 'open' where id = %s", (cohort,))
    anon = as_user(None)
    anon.execute("select count(*) from public.cohorts")
    check("an open cohort is public", anon.fetchone()[0] == 1)

    bea = as_user("bea")
    check("a student can join an open cohort",
          attempt(bea, "insert into public.enrollments (cohort_id, user_id, app_repo) values (%s, %s, 'bea/garden-swap')", (cohort, people["bea"])))
    check("a student cannot join as a mentor",
          not attempt(bea, "insert into public.enrollments (cohort_id, user_id, role) values (%s, %s, 'mentor')", (cohort, people["bea"])))
    cal = as_user("cal")
    check("a second student can join",
          attempt(cal, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cohort, people["cal"])))
    dee = as_user("dee")
    check("no one can enroll someone else",
          not attempt(dee, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cohort, people["bea"])))

    bea = as_user("bea")
    check("a student can share with their cohort",
          attempt(bea, "insert into public.shares (cohort_id, user_id, kind, url, note) values (%s, %s, 'bring-back', 'https://bea.github.io/garden-swap', 'My first round') returning id", (cohort, people["bea"])))
    share = last_rows[0][0]
    check("a share must link to https",
          not attempt(bea, "insert into public.shares (cohort_id, user_id, kind, url) values (%s, %s, 'bring-back', 'javascript:alert(1)')", (cohort, people["bea"])))

    cal = as_user("cal")
    cal.execute("select count(*) from public.shares where id = %s", (share,))
    check("a classmate can see what was shared", cal.fetchone()[0] == 1)
    cal.execute("select count(*) from public.profiles where id = %s", (people["bea"],))
    check("a classmate can see a classmate's profile", cal.fetchone()[0] == 1)
    cal.execute("select app_repo from public.enrollments where user_id = %s", (people["bea"],))
    row = cal.fetchone()
    check("a classmate can see which repository a classmate is building", row is not None and row[0] == "bea/garden-swap")
    check("a classmate can give feedback",
          attempt(cal, "insert into public.feedback (share_id, author_id, body) values (%s, %s, 'The seedling list made me smile.')", (share, people["cal"])))
    cal.execute("update public.shares set note = 'changed' where id = %s", (share,))
    check("a classmate cannot change someone else's share", cal.rowcount == 0)

    dee = as_user("dee")
    dee.execute("select count(*) from public.shares")
    check("someone outside the cohort sees no shares", dee.fetchone()[0] == 0)
    dee.execute("select count(*) from public.profiles where id = %s", (people["bea"],))
    check("someone outside the cohort cannot see a member's profile", dee.fetchone()[0] == 0)
    dee.execute("select count(*) from public.enrollments")
    check("someone outside the cohort sees no roster", dee.fetchone()[0] == 0)

    bea = as_user("bea")
    check("a student can give a calendar email for invitations",
          attempt(bea, "insert into public.calendar_contacts (cohort_id, user_id, email) values (%s, %s, 'bea@example.org')", (cohort, people["bea"])))
    cal = as_user("cal")
    cal.execute("select count(*) from public.calendar_contacts where user_id = %s", (people["bea"],))
    check("a classmate never sees another student's email", cal.fetchone()[0] == 0)
    ben = as_user("ben")
    ben.execute("select count(*) from public.calendar_contacts where cohort_id = %s", (cohort,))
    check("the teacher can see the emails given for invitations", ben.fetchone()[0] == 1)

    ben = as_user("ben")
    ben.execute("select count(*) from public.shares where cohort_id = %s", (cohort,))
    check("the teacher sees the cohort's shares", ben.fetchone()[0] == 1)

    # Showing an app in public is the student's own choice, and the public
    # reads three fields of it, never the roster (hub-privacy-notes.md).
    anon = as_user(None)
    anon.execute("select * from public.public_apps()")
    check("the public sees no cohort app until its student chooses to show it", anon.fetchall() == [])
    anon.execute("select count(*) from public.enrollments")
    check("the public still cannot read who is in a cohort", anon.fetchone()[0] == 0)
    ben = as_user("ben")
    check("a teacher cannot show a student's app in public",
          not attempt(ben, "update public.enrollments set app_public = true where user_id = %s", (people["bea"],)))
    cal = as_user("cal")
    cal.execute("update public.enrollments set app_public = true where user_id = %s", (people["bea"],))
    check("a classmate cannot show someone else's app in public", cal.rowcount == 0)
    bea = as_user("bea")
    check("a student can choose to show their app in public",
          attempt(bea, "update public.enrollments set app_public = true where user_id = %s", (people["bea"],)))
    anon = as_user(None)
    anon.execute("select * from public.public_apps()")
    rows = anon.fetchall()
    cols = [d[0] for d in anon.description]
    check("a shown app is public with only its name, repository, address, and that it is from a cohort",
          cols == ["app_name", "app_repo", "app_url", "kind"] and [(r[1], r[3]) for r in rows] == [("bea/garden-swap", "cohort")])
    # The student's "it is ready" and the teacher's hide are two switches,
    # and neither person can move the other's (migration 20261003090000).
    ben = as_user("ben")
    check("a teacher cannot turn off a student's word that their app is ready",
          not attempt(ben, "update public.enrollments set app_public = false where user_id = %s", (people["bea"],)))
    cal = as_user("cal")
    check("a classmate cannot hide someone else's app",
          not attempt(cal, "insert into public.app_hides (cohort_id, user_id, hidden_by) values (%s, %s, %s)", (cohort, people["bea"], people["cal"])))
    dee = as_user("dee")
    check("someone outside the cohort cannot hide an app in it",
          not attempt(dee, "insert into public.app_hides (cohort_id, user_id, hidden_by) values (%s, %s, %s)", (cohort, people["bea"], people["dee"])))
    bea = as_user("bea")
    check("a student cannot use the teacher's hide on their own app",
          not attempt(bea, "insert into public.app_hides (cohort_id, user_id, hidden_by) values (%s, %s, %s)", (cohort, people["bea"], people["bea"])))
    ben = as_user("ben")
    check("a teacher cannot hide an app in someone else's name",
          not attempt(ben, "insert into public.app_hides (cohort_id, user_id, hidden_by) values (%s, %s, %s)", (cohort, people["bea"], people["cal"])))
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot hide an app",
          not attempt(ben_agent, "insert into public.app_hides (cohort_id, user_id, hidden_by) values (%s, %s, %s)", (cohort, people["bea"], people["ben"])))
    ben = as_user("ben")
    check("a teacher can hide an app from public view, with a reason",
          attempt(ben, "insert into public.app_hides (cohort_id, user_id, hidden_by, reason) values (%s, %s, %s, 'It names a client.')", (cohort, people["bea"], people["ben"])))
    anon = as_user(None)
    anon.execute("select count(*) from public.public_apps()")
    check("a hidden app is no longer in the public list", anon.fetchone()[0] == 0)
    anon.execute("select count(*) from public.app_hides")
    check("the public cannot read what is hidden, or why", anon.fetchone()[0] == 0)
    cal = as_user("cal")
    cal.execute("select app_repo, app_public from public.enrollments where user_id = %s", (people["bea"],))
    check("a hidden app stays on the cohort's own pages, still marked ready", cal.fetchone() == ("bea/garden-swap", True))
    cal.execute("select count(*) from public.app_hides")
    check("a classmate cannot see that an app is hidden, or why", cal.fetchone()[0] == 0)
    cal.execute("delete from public.app_hides where user_id = %s", (people["bea"],))
    check("a classmate cannot show a hidden app again", cal.rowcount == 0)
    dee = as_user("dee")
    dee.execute("select count(*) from public.app_hides")
    check("someone outside the cohort sees no hides", dee.fetchone()[0] == 0)
    bea = as_user("bea")
    bea.execute("select reason from public.app_hides where user_id = %s", (people["bea"],))
    check("the student sees that their app is hidden, and why", bea.fetchone() == ("It names a client.",))
    bea.execute("delete from public.app_hides where user_id = %s", (people["bea"],))
    check("a student cannot undo the teacher's hide", bea.rowcount == 0)
    bea.execute("update public.app_hides set reason = null where user_id = %s", (people["bea"],))
    check("a student cannot change the teacher's reason", bea.rowcount == 0)
    check("a student can still turn their own switch while the app is hidden",
          attempt(bea, "update public.enrollments set app_public = false where user_id = %s", (people["bea"],))
          and attempt(bea, "update public.enrollments set app_public = true where user_id = %s", (people["bea"],)))
    anon = as_user(None)
    anon.execute("select count(*) from public.public_apps()")
    check("turning it back on does not undo the hide", anon.fetchone()[0] == 0)
    agent = as_agent("bea")
    agent.execute("delete from public.app_hides where user_id = %s", (people["bea"],))
    check("a student's agent cannot undo the hide", agent.rowcount == 0)
    agent.execute("select count(*) from public.app_hides where user_id = %s", (people["bea"],))
    check("a student's agent can read that the student's app is hidden", agent.fetchone()[0] == 1)
    ben_agent = as_agent("ben")
    ben_agent.execute("delete from public.app_hides where user_id = %s", (people["bea"],))
    check("a teacher's agent cannot show a hidden app again", ben_agent.rowcount == 0)
    ben = as_user("ben")
    ben.execute("update public.app_hides set reason = 'It names a client, for now.' where user_id = %s", (people["bea"],))
    check("a teacher can change the reason", ben.rowcount == 1)
    ben.execute("delete from public.app_hides where user_id = %s", (people["bea"],))
    anon = as_user(None)
    anon.execute("select app_repo from public.public_apps()")
    check("a teacher can show it again, and it is back in the public list", ben.rowcount == 1 and anon.fetchall() == [("bea/garden-swap",)])

    # Naming them by hand is an admin's (20261226010000); Ben is one.
    su.execute("reset role")
    su.execute("update public.teachers set can_admin = true where user_id = %s", (people["ben"],))
    ben = as_user("ben")
    check("an admin can name the cohort's private repository and team",
          attempt(ben, "update public.cohorts set github_repo = 'humanshaped/cohort-fall-2026', github_team = 'cohort-fall-2026' where id = %s", (cohort,)))
    check("a cohort's repository must be in the humanshaped organization",
          not attempt(ben, "update public.cohorts set github_repo = 'someone/else' where id = %s", (cohort,)))
    su.execute("reset role")
    su.execute("update public.teachers set can_admin = false where user_id = %s", (people["ben"],))
    bea = as_user("bea")
    bea.execute("update public.cohorts set github_team = 'mine' where id = %s", (cohort,))
    check("a student cannot change the cohort's team", bea.rowcount == 0)
    check("a student cannot mark themselves a member of the cohort's team",
          not attempt(bea, "insert into public.github_access (cohort_id, user_id, state) values (%s, %s, 'member')", (cohort, people["bea"])))
    su4 = conn.cursor(); su4.execute("reset role")
    su4.execute("insert into public.github_access (cohort_id, user_id, state) values (%s, %s, 'invited'), (%s, %s, 'member')",
                (cohort, people["bea"], cohort, people["cal"]))
    bea = as_user("bea")
    bea.execute("select user_id from public.github_access")
    check("a student sees only their own GitHub access", [str(r[0]) for r in bea.fetchall()] == [people["bea"]])
    bea.execute("update public.github_access set state = 'member' where user_id = %s", (people["bea"],))
    check("a student cannot change their own GitHub access", bea.rowcount == 0)
    ben = as_user("ben")
    ben.execute("select count(*) from public.github_access where cohort_id = %s", (cohort,))
    check("the teacher sees everyone's GitHub access", ben.fetchone()[0] == 2)
    dee = as_user("dee")
    dee.execute("select count(*) from public.github_access")
    check("someone outside the cohort sees no GitHub access", dee.fetchone()[0] == 0)

    # A student's own AI agent reads what they can read, and writes nothing.
    agent = as_agent("bea")
    agent.execute("select count(*) from public.shares where cohort_id = %s", (cohort,))
    check("a student's agent can read what the student shared with the cohort", agent.fetchone()[0] == 1)
    agent.execute("select count(*) from public.sessions where cohort_id = %s", (cohort,))
    check("a student's agent reads the cohort without error", agent.fetchone() is not None)
    check("a student's agent cannot share on their behalf",
          not attempt(agent, "insert into public.shares (cohort_id, user_id, kind, note) values (%s, %s, 'ai-review', 'from the agent')", (cohort, people["bea"])))
    check("a student's agent cannot give feedback",
          not attempt(agent, "insert into public.feedback (share_id, author_id, body) values (%s, %s, 'from the agent')", (share, people["bea"])))
    agent.execute("update public.enrollments set app_name = 'renamed by agent' where user_id = %s", (people["bea"],))
    check("a student's agent cannot change their app details", agent.rowcount == 0)
    agent.execute("update public.enrollments set app_public = false where user_id = %s", (people["bea"],))
    check("a student's agent cannot change whether their app is shown", agent.rowcount == 0)
    agent.execute("select count(*) from public.calendar_contacts where user_id = %s", (people["bea"],))
    check("a student's agent cannot read even their own calendar email", agent.fetchone()[0] == 0)
    check("a student's agent cannot leave the cohort for them",
          not attempt(agent, "select public.leave_cohort(%s)", (cohort,)))
    check("a student's agent cannot delete their account",
          not attempt(agent, "select public.delete_my_account()"))
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot create a cohort",
          not attempt(ben_agent, "insert into public.cohorts (slug, title, created_by) values ('agent-made', 'Agent', %s)", (people["ben"],)))
    bea = as_user("bea")
    bea.execute("select count(*) from public.calendar_contacts where user_id = %s", (people["bea"],))
    check("signed in on the site, the student still sees their own calendar email", bea.fetchone()[0] == 1)

    ben = as_user("ben")
    ben.execute("insert into public.app_hides (cohort_id, user_id, hidden_by) values (%s, %s, %s)", (cohort, people["bea"], people["ben"]))
    bea = as_user("bea")
    bea.execute("select public.leave_cohort(%s)", (cohort,))
    su3 = conn.cursor(); su3.execute("reset role")
    su3.execute("select count(*) from public.app_hides where user_id = %s", (people["bea"],))
    check("when someone leaves, the teacher's hide on their app leaves too", su3.fetchone()[0] == 0)
    cal = as_user("cal")
    cal.execute("select count(*) from public.shares where user_id = %s", (people["bea"],))
    check("when someone leaves, what they shared leaves with them", cal.fetchone()[0] == 0)
    su3 = conn.cursor(); su3.execute("reset role")
    su3.execute("select count(*) from public.calendar_contacts where user_id = %s", (people["bea"],))
    check("when someone leaves, their calendar email leaves too", su3.fetchone()[0] == 0)
    su3.execute("select app_public from public.enrollments where user_id = %s", (people["bea"],))
    still_shown = su3.fetchone()[0]
    anon = as_user(None)
    anon.execute("select count(*) from public.public_apps()")
    check("when someone leaves, their app is no longer shown in public", anon.fetchone()[0] == 0 and still_shown is False)
    cal = as_user("cal")  # the check above switched the session back to the superuser
    cal.execute("select count(*) from public.profiles where id = %s", (people["bea"],))
    check("after leaving, a former classmate's profile is no longer visible", cal.fetchone()[0] == 0)

    cal = as_user("cal")
    cal.execute("select public.delete_my_account()")
    su2 = conn.cursor()
    su2.execute("reset role")
    su2.execute("select count(*) from public.enrollments where user_id = %s", (people["cal"],))
    gone = su2.fetchone()[0] == 0
    su2.execute("select count(*) from auth.users where id = %s", (people["cal"],))
    check("deleting my account removes me everywhere", gone and su2.fetchone()[0] == 0)

    # Becoming a teacher: a request on the site, decided by someone who
    # can approve (only Ben at launch).
    su5 = conn.cursor(); su5.execute("reset role")
    su5.execute("select can_approve from public.teachers where user_id = %s", (people["ben"],))
    check("Ben's first sign-in lets him approve new teachers", su5.fetchone()[0] is True)

    agent = as_agent("dee")
    check("a person's agent cannot ask to teach for them",
          not attempt(agent, "insert into public.teacher_requests (user_id, why) values (%s, 'from the agent')", (people["dee"],)))
    dee = as_user("dee")
    check("someone who is not a teacher can ask to teach",
          attempt(dee, "insert into public.teacher_requests (user_id, why, brings) values (%s, 'I run a maker space.', 'A room and a projector')", (people["dee"],)))
    check("no one can ask to teach on someone else's behalf",
          not attempt(dee, "insert into public.teacher_requests (user_id, why) values (%s, 'For bea')", (people["bea"],)))
    bea = as_user("bea")
    check("no one can ask as an already approved request",
          not attempt(bea, "insert into public.teacher_requests (user_id, why, state) values (%s, 'Approve me', 'approved')", (people["bea"],)))
    check("a second person can ask to teach",
          attempt(bea, "insert into public.teacher_requests (user_id, why) values (%s, 'I teach adults to write.')", (people["bea"],)))
    bea.execute("select count(*) from public.teacher_requests")
    check("a person sees only their own request to teach", bea.fetchone()[0] == 1)
    check("no one can approve their own request",
          not attempt(bea, "update public.teacher_requests set state = 'approved' where user_id = %s", (people["bea"],)))
    check("a person can change the words of their own waiting request",
          attempt(bea, "update public.teacher_requests set why = 'I teach adults to write, at night.' where user_id = %s returning why", (people["bea"],)) and len(last_rows) == 1)
    check("a person cannot decide their own request through the decision function",
          not attempt(bea, "select public.decide_teacher_request(%s, true)", (people["bea"],)))
    anon = as_user(None)
    check("the public cannot read requests to teach",
          not attempt(anon, "select count(*) from public.teacher_requests") or last_rows[0][0] == 0)


    agent = as_agent("dee")
    agent.execute("update public.teacher_requests set why = 'rewritten by the agent' where user_id = %s", (people["dee"],))
    check("a person's agent cannot change their request", agent.rowcount == 0)
    agent.execute("delete from public.teacher_requests where user_id = %s", (people["dee"],))
    check("a person's agent cannot take their request back", agent.rowcount == 0)
    ben_agent = as_agent("ben")
    check("Ben's agent cannot approve a request",
          not attempt(ben_agent, "select public.decide_teacher_request(%s, true)", (people["dee"],)))

    ben = as_user("ben")
    ben.execute("select count(*) from public.teacher_requests")
    check("someone who can approve sees every request", ben.fetchone()[0] == 2)
    ben.execute("select count(*) from public.profiles where id in (%s, %s)", (people["dee"], people["bea"]))
    check("someone who can approve sees who is asking", ben.fetchone()[0] == 2)
    check("Ben can approve a request",
          attempt(ben, "select public.decide_teacher_request(%s, true, 'Welcome.')", (people["dee"],)))
    ben.execute("select invited_by, can_approve from public.teachers where user_id = %s", (people["dee"],))
    row = ben.fetchone()
    check("approving adds the teacher, invited by the approver, who cannot approve others", row is not None and str(row[0]) == people["ben"] and row[1] is False)
    check("a request cannot be decided twice",
          not attempt(ben, "select public.decide_teacher_request(%s, false)", (people["dee"],)))

    dee = as_user("dee")
    check("a newly approved teacher can create a cohort",
          attempt(dee, "insert into public.cohorts (slug, title, created_by) values ('dee-spring', 'Spring', %s) returning id", (people["dee"],)))
    dee.execute("select count(*) from public.teacher_requests")
    check("a teacher who cannot approve sees no one else's request", dee.fetchone()[0] == 1)
    check("a teacher who cannot approve cannot decide a request",
          not attempt(dee, "select public.decide_teacher_request(%s, true)", (people["bea"],)))
    dee.execute("update public.teachers set can_approve = true where user_id = %s", (people["dee"],))
    check("a teacher cannot give themselves the right to approve", dee.rowcount == 0)
    check("a teacher cannot add another teacher by hand",
          not attempt(dee, "insert into public.teachers (user_id, invited_by) values (%s, %s)", (people["bea"], people["dee"])))
    attempt(dee, "delete from public.teacher_requests where user_id = %s", (people["dee"],))
    check("someone who already teaches cannot ask to teach again",
          not attempt(dee, "insert into public.teacher_requests (user_id, why) values (%s, 'again')", (people["dee"],)))

    ben = as_user("ben")
    check("Ben can decline a request with an answer",
          attempt(ben, "select public.decide_teacher_request(%s, false, 'Take a cohort first.')", (people["bea"],)))
    bea = as_user("bea")
    bea.execute("select state, reply from public.teacher_requests where user_id = %s", (people["bea"],))
    check("the person sees the answer to their request", bea.fetchone() == ("declined", "Take a cohort first."))
    bea.execute("select count(*) from public.teachers where user_id = %s", (people["bea"],))
    check("declining adds no teacher", bea.fetchone()[0] == 0)
    bea.execute("update public.teacher_requests set why = 'changed after' where user_id = %s", (people["bea"],))
    check("a decided request can no longer be changed", bea.rowcount == 0)
    bea.execute("delete from public.teacher_requests where user_id = %s", (people["bea"],))
    check("a person can take their request back", bea.rowcount == 1)

    # The credential (migration 20261003070000): issued by a teacher of a
    # finished cohort, signed outside the browser, public one at a time.
    su6 = conn.cursor(); su6.execute("reset role")
    for name in ["eve", "fay"]:
        uid = str(uuid.uuid4())
        su6.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                    (uid, f'{{"user_name": "{name}", "provider_id": "{abs(hash(name)) % 10**8}"}}'))
        people[name] = uid
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('cred-cohort', 'Credential cohort', %s, 'open') returning id", (people["ben"],))
    cc = last_rows[0][0]
    for name in ["eve", "fay"]:
        cur = as_user(name)
        attempt(cur, "insert into public.enrollments (cohort_id, user_id, app_name, app_repo, app_url) values (%s, %s, 'Garden Swap', %s, 'https://example.org/app')",
                (cc, people[name], f"{name}/garden-swap"))
    ben = as_user("ben")
    attempt(ben, "update public.cohorts set status = 'running' where id = %s", (cc,))
    issue = ("insert into public.credentials (user_id, cohort_id, issued_by, platforms, platform_links, evidence_repo, app_name, app_url) "
             "values (%s, %s, %s, %s, %s, %s, 'Garden Swap', 'https://example.org/app') returning id")
    def issue_args(who, by="ben", platforms=("web",), links="{}", repo=None):
        return (people[who], cc, people[by], list(platforms), links, repo or f"{who}/garden-swap")
    check("no one is credentialed while the cohort is still running",
          not attempt(ben, issue, issue_args("eve")))
    attempt(ben, "update public.cohorts set status = 'finished' where id = %s", (cc,))
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot issue a credential",
          not attempt(ben_agent, issue, issue_args("eve")))
    eve = as_user("eve")
    check("a student cannot issue their own credential",
          not attempt(eve, issue, issue_args("eve", by="eve")))
    dee = as_user("dee")
    check("a teacher of another cohort cannot issue one for this cohort",
          not attempt(dee, issue, issue_args("eve", by="dee")))
    ben = as_user("ben")
    check("a credential cannot be issued to someone outside the cohort",
          not attempt(ben, issue, issue_args("dee")))
    check("every credential starts with the web",
          not attempt(ben, issue, issue_args("eve", platforms=("android", "web"), links='{"android": "https://example.org/a"}')))
    check("a platform outside the list is refused",
          not attempt(ben, issue, issue_args("eve", platforms=("web", "gameboy"), links='{"gameboy": "https://example.org/g"}')))
    check("a further platform needs an https link",
          not attempt(ben, issue, issue_args("eve", platforms=("web", "android"), links='{"android": "http://example.org/a"}')))
    check("a credential cannot be recorded as already signed",
          not attempt(ben, issue.replace("app_url)", "app_url, signed)").replace("'https://example.org/app')", "'https://example.org/app', '{}')"), issue_args("eve")))
    check("a teacher of the finished cohort can issue a credential to someone in it",
          attempt(ben, issue, issue_args("eve", platforms=("web", "android"), links='{"android": "https://play.google.com/store/apps/details?id=x"}')))
    cred = last_rows[0][0]
    check("one credential per person per cohort",
          not attempt(ben, issue, issue_args("eve")))

    anon = as_user(None)
    anon.execute("select count(*) from public.credentials")
    check("the public cannot list who holds a credential", anon.fetchone()[0] == 0)
    anon.execute("select state, signed from public.public_credential(%s)", (cred,))
    check("an unsigned credential's public page says only that it is waiting", anon.fetchone() == ("waiting", None))
    fay = as_user("fay")
    fay.execute("select count(*) from public.credentials")
    check("a classmate cannot read someone else's credential record", fay.fetchone()[0] == 0)
    eve = as_user("eve")
    eve.execute("select count(*) from public.credentials where id = %s", (cred,))
    check("the holder can read their own credential", eve.fetchone()[0] == 1)
    eve.execute("select private.is_alum()")
    check("holding a credential makes someone an alum", eve.fetchone()[0] is True)
    changed = attempt(eve, "update public.credentials set app_name = 'Renamed by the holder' where id = %s returning id", (cred,)) and len(last_rows) == 1
    check("the holder cannot change their own credential", not changed)

    ben = as_user("ben")
    check("a teacher can correct the evidence before it is signed",
          attempt(ben, "update public.credentials set app_name = 'Garden Swap!' where id = %s", (cred,)))
    check("a file for another record cannot be attached",
          not attempt(ben, """update public.credentials set signed = '{"id": "https://humanshaped.org/credential/?id=00000000-0000-0000-0000-000000000000", "issuer": {"id": "did:web:humanshaped.org"}, "proof": {"cryptosuite": "eddsa-rdfc-2022", "proofValue": "z1"}}' where id = %s""", (cred,)))
    good = ('{"id": "https://humanshaped.org/credential/?id=%s", "issuer": {"id": "did:web:humanshaped.org"}, '
            '"proof": {"cryptosuite": "eddsa-rdfc-2022", "proofValue": "z1"}}') % cred
    ben_agent = as_agent("ben")
    ben_agent.execute("update public.credentials set signed = %s where id = %s", (good, cred))
    check("a teacher's agent cannot attach the signed file", ben_agent.rowcount == 0)
    ben = as_user("ben")
    check("a teacher can attach the signed file, and the time it was signed is recorded",
          attempt(ben, "update public.credentials set signed = %s where id = %s returning signed_at is not null, credential_url", (good, cred))
          and last_rows[0][0] is True and last_rows[0][1].endswith(str(cred)))
    check("a signed credential cannot change",
          not attempt(ben, "update public.credentials set platforms = '{web}', platform_links = '{}' where id = %s", (cred,)))
    check("a teacher cannot delete a signed credential",
          attempt(ben, "delete from public.credentials where id = %s returning id", (cred,)) and last_rows == [])
    anon = as_user(None)
    anon.execute("select state, signed ->> 'id' from public.public_credential(%s)", (cred,))
    row = anon.fetchone()
    check("anyone with the link can read a signed credential", row is not None and row[0] == "signed" and row[1].endswith(str(cred)))
    agent = as_agent("eve")
    agent.execute("select count(*) from public.credentials where id = %s", (cred,))
    check("a holder's agent can read their credential", agent.fetchone()[0] == 1)
    agent.execute("delete from public.credentials where id = %s", (cred,))
    check("a holder's agent cannot delete their credential", agent.rowcount == 0)

    ben_agent = as_agent("ben")
    ben_agent.execute("update public.credentials set revoked_at = now() where id = %s", (cred,))
    check("a teacher's agent cannot revoke a credential", ben_agent.rowcount == 0)
    ben = as_user("ben")
    check("a teacher can revoke a signed credential, with a reason",
          attempt(ben, "update public.credentials set revoked_at = now(), revoked_reason = 'Replaced by a higher level.' where id = %s returning id", (cred,)) and len(last_rows) == 1)
    anon = as_user(None)
    anon.execute("select state, signed from public.public_credential(%s)", (cred,))
    check("a revoked credential's public page says so, and no longer shows the file", anon.fetchone() == ("revoked", None))
    eve = as_user("eve")
    eve.execute("select private.is_alum()")
    check("a revoked credential no longer makes someone an alum", eve.fetchone()[0] is False)
    ben = as_user("ben")
    check("a revoked credential stays revoked",
          not attempt(ben, "update public.credentials set revoked_at = null, revoked_reason = null where id = %s", (cred,)))
    check("after revoking, a new credential can be issued for the same cohort",
          attempt(ben, issue, issue_args("eve", platforms=("web", "android", "windows"),
                                         links='{"android": "https://example.org/a", "windows": "https://example.org/w"}')))
    fresh = last_rows[0][0]
    check("a teacher can remove an unsigned record made by mistake",
          attempt(ben, "delete from public.credentials where id = %s returning id", (fresh,)) and len(last_rows) == 1)
    eve = as_user("eve")
    check("the holder can remove their own credential",
          attempt(eve, "delete from public.credentials where id = %s returning id", (cred,)) and len(last_rows) == 1)

    # The live session: the "show your work" queue, and checks for
    # understanding (migration 20261003080000).
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('live-test', 'Live', %s, 'open') returning id", (people["ben"],))
    live = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (live,))
    s1 = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (cohort,))
    other_session = last_rows[0][0]
    for name in ["bea", "eve"]:
        cur = as_user(name)
        attempt(cur, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (live, people[name]))
    bea = as_user("bea")
    attempt(bea, "insert into public.shares (cohort_id, user_id, kind, url, note) values (%s, %s, 'bring-back', 'https://bea.github.io/garden-swap', 'Round two') returning id", (live, people["bea"]))
    bea_share = last_rows[0][0]

    check("a person in the cohort can add their app to the queue",
          attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url, note) values (%s, %s, %s, 'app', 'https://bea.github.io/garden-swap', 'The new list') returning id", (live, s1, people["bea"])))
    item = last_rows[0][0]
    check("a person can add a share they already made",
          attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url, share_id) values (%s, %s, %s, 'share', 'https://bea.github.io/garden-swap', %s) returning id", (live, s1, people["bea"], bea_share)))
    check("no one can add to the queue for someone else",
          not attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'link', 'https://example.org')", (live, s1, people["eve"])))
    check("an item cannot be added as already shown",
          not attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url, state) values (%s, %s, %s, 'link', 'https://example.org', 'shown')", (live, s1, people["bea"])))
    check("a queue item must link to https",
          not attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'link', 'javascript:alert(1)')", (live, s1, people["bea"])))
    check("a queue item must belong to a session of its own cohort",
          not attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'link', 'https://example.org')", (live, other_session, people["bea"])))
    fay = as_user("fay")
    check("someone outside the cohort cannot add to its queue",
          not attempt(fay, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'link', 'https://example.org')", (live, s1, people["fay"])))
    fay.execute("select count(*) from public.live_queue")
    check("someone outside the cohort sees none of its queue", fay.fetchone()[0] == 0)
    eve = as_user("eve")
    eve.execute("select count(*) from public.live_queue where cohort_id = %s", (live,))
    check("a classmate sees the whole queue", eve.fetchone()[0] == 2)
    eve.execute("update public.live_queue set state = 'shown' where id = %s", (item,))
    check("a classmate cannot mark someone else's item shown", eve.rowcount == 0)
    eve.execute("delete from public.live_queue where id = %s", (item,))
    check("a classmate cannot take someone else's item off", eve.rowcount == 0)
    ben = as_user("ben")
    ben.execute("update public.live_queue set state = 'shown' where id = %s returning shown_at", (item,))
    check("the teacher can mark an item shown, and the time is kept", ben.rowcount == 1 and ben.fetchone()[0] is not None)
    bea = as_user("bea")
    check("an item's link cannot be changed once it is in the queue",
          not attempt(bea, "update public.live_queue set url = 'https://example.org/else' where id = %s", (item,)))
    bea.execute("update public.live_queue set state = 'waiting' where id = %s", (item,))
    check("the person can put their own item back in the queue", bea.rowcount == 1)

    # Showing a learner's app (migration 20261209080000): everyone opens it
    # in their own tab, and the check is kept with the link.
    check("a person can offer their app for everyone to open in their own tab",
          attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'tab', 'https://bea.onrender.com/') returning id", (live, s1, people["bea"])))
    tab_item = last_rows[0][0]
    check("a tab cannot become an app on the stage",
          not attempt(bea, "update public.live_queue set kind = 'app' where id = %s", (tab_item,)))
    check("a waiting app cannot become a screen",
          not attempt(bea, "update public.live_queue set kind = 'screen' where id = %s", (item,)))
    ben = as_user("ben")
    check("the teacher can send a waiting app to everyone's own tab",
          attempt(ben, "update public.live_queue set kind = 'tab' where id = %s returning kind", (item,)) and last_rows == [("tab",)])
    eve = as_user("eve")
    check("a classmate cannot change how someone else's work is shown",
          attempt(eve, "update public.live_queue set kind = 'tab' where id = %s returning 1", (tab_item,)) and last_rows == [])
    bea = as_user("bea")
    check("a learner keeps the check with their own link",
          attempt(bea, "update public.enrollments set app_url = 'https://bea.onrender.com/', app_check = 'refuses' where cohort_id = %s and user_id = %s returning app_check", (live, people["bea"])) and last_rows == [("refuses",)])
    check("a check is one of the words the frame check says",
          not attempt(bea, "update public.enrollments set app_check = 'great' where cohort_id = %s and user_id = %s", (live, people["bea"])))
    check("a new address forgets the old check",
          attempt(bea, "update public.enrollments set app_url = 'https://bea.github.io/garden-swap' where cohort_id = %s and user_id = %s returning app_check", (live, people["bea"])) and last_rows == [(None,)])
    eve = as_user("eve")
    check("a classmate cannot set someone else's check",
          attempt(eve, "update public.enrollments set app_check = 'ok' where cohort_id = %s and user_id = %s returning 1", (live, people["bea"])) and last_rows == [])
    as_user("bea").execute("delete from public.live_queue where id = %s", (tab_item,))

    ben = as_user("ben")
    check("the teacher can ask a question with choices",
          attempt(ben, "insert into public.live_checks (cohort_id, session_id, created_by, prompt, choices) values (%s, %s, %s, 'Which part is the parity matrix for?', array['Planning', 'Testing', 'Both']) returning id", (live, s1, people["ben"])))
    q = last_rows[0][0]
    check("the teacher can ask a question to answer in your own words",
          attempt(ben, "insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'What would you ask the agent next?') returning id", (live, s1, people["ben"])))
    q_words = last_rows[0][0]
    check("a question has two to six choices",
          not attempt(ben, "insert into public.live_checks (cohort_id, session_id, created_by, prompt, choices) values (%s, %s, %s, 'One?', array['Only'])", (live, s1, people["ben"])))
    bea = as_user("bea")
    check("a student cannot ask the cohort a question",
          not attempt(bea, "insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'Mine?')", (live, s1, people["bea"])))
    dee = as_user("dee")
    check("a teacher of another cohort cannot ask this one a question",
          not attempt(dee, "insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'Hello?')", (live, s1, people["dee"])))
    fay = as_user("fay")
    fay.execute("select count(*) from public.live_checks")
    check("someone outside the cohort sees none of its questions", fay.fetchone()[0] == 0)

    bea = as_user("bea")
    check("a student can answer by choosing",
          attempt(bea, "insert into public.live_answers (check_id, cohort_id, user_id, choice) values (%s, %s, %s, 3)", (q, live, people["bea"])))
    check("a student can answer in their own words",
          attempt(bea, "insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'Why it fails offline')", (q_words, live, people["bea"])))
    check("a choice must be one of the question's choices",
          not attempt(bea, "update public.live_answers set choice = 9 where check_id = %s and user_id = %s", (q, people["bea"])))
    check("a student can change their answer while the question is open",
          attempt(bea, "update public.live_answers set choice = 1 where check_id = %s and user_id = %s returning choice", (q, people["bea"])) and last_rows == [(1,)])
    eve = as_user("eve")
    check("no one can answer for someone else",
          not attempt(eve, "insert into public.live_answers (check_id, cohort_id, user_id, choice) values (%s, %s, %s, 2)", (q, live, people["bea"])))
    attempt(eve, "insert into public.live_answers (check_id, cohort_id, user_id, choice) values (%s, %s, %s, 1)", (q, live, people["eve"]))
    eve.execute("select user_id from public.live_answers")
    check("a student sees only their own answers", [str(r[0]) for r in eve.fetchall()] == [people["eve"]])
    eve.execute("select count(*) from public.check_tally(%s)", (q,))
    check("students see no tally until the teacher shows it", eve.fetchone()[0] == 0)
    ben = as_user("ben")
    ben.execute("select count(*) from public.live_answers where check_id = %s", (q,))
    check("the teacher sees everyone's answers", ben.fetchone()[0] == 2)
    ben.execute("select choice, answers from public.check_tally(%s)", (q,))
    check("the teacher always sees the tally", ben.fetchall() == [(1, 2)])
    ben.execute("update public.live_answers set choice = 2 where check_id = %s and user_id = %s", (q, people["eve"]))
    check("the teacher cannot change a student's answer", ben.rowcount == 0)
    check("a question cannot be reworded once it is asked",
          not attempt(ben, "update public.live_checks set prompt = 'Something else' where id = %s", (q,)))
    ben.execute("update public.live_checks set show_tally = true where id = %s", (q,))
    eve = as_user("eve")
    eve.execute("select choice, answers from public.check_tally(%s)", (q,))
    check("once shown, students see the anonymous tally", eve.fetchall() == [(1, 2)])
    eve.execute("select * from public.check_tally(%s)", (q,))
    check("the tally names no one", [d[0] for d in eve.description] == ["choice", "answers"])
    fay = as_user("fay")
    fay.execute("select count(*) from public.check_tally(%s)", (q,))
    check("someone outside the cohort sees no tally", fay.fetchone()[0] == 0)
    bea = as_user("bea")
    bea.execute("update public.live_checks set state = 'closed' where id = %s", (q,))
    check("a student cannot close a question", bea.rowcount == 0)
    ben = as_user("ben")
    ben.execute("update public.live_checks set state = 'closed' where id = %s returning closed_at", (q,))
    check("the teacher can close a question", ben.rowcount == 1 and ben.fetchone()[0] is not None)
    bea = as_user("bea")
    check("no one answers a closed question",
          not attempt(bea, "update public.live_answers set choice = 2 where check_id = %s and user_id = %s", (q, people["bea"])))

    # A student's agent can see what is happening in the session, and
    # cannot act in it.
    agent = as_agent("bea")
    agent.execute("select count(*) from public.live_queue where cohort_id = %s", (live,))
    check("a student's agent can read the session's queue", agent.fetchone()[0] == 2)
    agent.execute("select count(*) from public.live_answers where user_id = %s", (people["bea"],))
    check("a student's agent can read the student's own answers", agent.fetchone()[0] == 2)
    check("a student's agent cannot add to the queue",
          not attempt(agent, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'link', 'https://example.org')", (live, s1, people["bea"])))
    agent.execute("update public.live_queue set state = 'shown' where id = %s", (item,))
    check("a student's agent cannot mark an item shown", agent.rowcount == 0)
    agent.execute("delete from public.live_queue where id = %s", (item,))
    check("a student's agent cannot take an item off", agent.rowcount == 0)
    check("a student's agent cannot answer a question",
          not attempt(agent, "insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'from the agent')", (q_words, live, people["eve"])) and
          not attempt(as_agent("eve"), "insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'from the agent')", (q_words, live, people["eve"])))
    agent = as_agent("bea")
    agent.execute("update public.live_answers set body = 'rewritten by the agent' where check_id = %s and user_id = %s", (q_words, people["bea"]))
    check("a student's agent cannot change an answer", agent.rowcount == 0)
    agent.execute("delete from public.live_answers where user_id = %s", (people["bea"],))
    check("a student's agent cannot take an answer back", agent.rowcount == 0)
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot ask a question",
          not attempt(ben_agent, "insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'From the agent?')", (live, s1, people["ben"])))
    ben_agent.execute("update public.live_checks set state = 'open' where id = %s", (q,))
    check("a teacher's agent cannot reopen a question", ben_agent.rowcount == 0)

    # Kept only as long as the session needs it.
    eve = as_user("eve")
    attempt(eve, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'link', 'https://example.org')", (live, s1, people["eve"]))
    eve.execute("select public.leave_cohort(%s)", (live,))
    su7 = conn.cursor(); su7.execute("reset role")
    su7.execute("select (select count(*) from public.live_queue where user_id = %s) + (select count(*) from public.live_answers where user_id = %s)", (people["eve"], people["eve"]))
    check("when someone leaves, their queue items and answers leave with them", su7.fetchone()[0] == 0)
    ben = as_user("ben")
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (live,))
    su7 = conn.cursor(); su7.execute("reset role")
    su7.execute("select (select count(*) from public.live_queue where cohort_id = %s) + (select count(*) from public.live_checks where cohort_id = %s) + (select count(*) from public.live_answers where cohort_id = %s)", (live, live, live))
    check("when the cohort is finished, its queue, questions, and answers are deleted", su7.fetchone()[0] == 0)

    # The teaching tools (migration 20261003100000): a room for each group,
    # what the teacher heard, the builder's question, and ready or not yet.
    # bea and eve are partners in one group, fay is a classmate in another,
    # dee teaches elsewhere, and anon is the public.
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('tools-test', 'Tools', %s, 'open') returning id", (people["ben"],))
    tc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (tc,))
    t1 = last_rows[0][0]
    for name in ["bea", "eve", "fay"]:
        cur = as_user(name)
        attempt(cur, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (tc, people[name]))
    ben = as_user("ben")
    attempt(ben, "insert into public.groups (cohort_id, name) values (%s, 'Trio A') returning id", (tc,))
    ga = last_rows[0][0]
    attempt(ben, "insert into public.groups (cohort_id, name) values (%s, 'Trio B') returning id", (tc,))
    gb = last_rows[0][0]
    attempt(ben, "insert into public.group_members (group_id, user_id) values (%s, %s), (%s, %s), (%s, %s)",
            (ga, people["bea"], ga, people["eve"], gb, people["fay"]))

    check("a teacher can give a group its own Meet link",
          attempt(ben, "update public.groups set meet_url = 'https://meet.google.com/aaa-bbbb-ccc' where id = %s returning id", (ga,)) and len(last_rows) == 1)
    check("a group's Meet link must be https",
          not attempt(ben, "update public.groups set meet_url = 'http://meet.google.com/aaa' where id = %s", (gb,)))
    bea = as_user("bea")
    bea.execute("update public.groups set meet_url = 'https://example.org/mine' where id = %s", (ga,))
    check("a student cannot change their group's Meet link", bea.rowcount == 0)
    bea.execute("select meet_url from public.groups where id = %s", (ga,))
    check("a student reads their group's Meet link", bea.fetchone() == ("https://meet.google.com/aaa-bbbb-ccc",))
    dee = as_user("dee")
    dee.execute("select count(*) from public.groups where cohort_id = %s", (tc,))
    check("someone outside the cohort sees none of its groups or rooms", dee.fetchone()[0] == 0)
    anon = as_user(None)
    anon.execute("select count(*) from public.groups")
    check("the public sees no group rooms", anon.fetchone()[0] == 0)
    ben_agent = as_agent("ben")
    ben_agent.execute("update public.groups set meet_url = 'https://example.org/agent' where id = %s", (ga,))
    check("a teacher's agent cannot change a group's Meet link", ben_agent.rowcount == 0)

    ben = as_user("ben")
    check("a teacher can write what they heard in a session's checks",
          attempt(ben, "update public.sessions set heard = 'Most of you can name your one rule now. Next week starts with data.' where id = %s returning id", (t1,)) and len(last_rows) == 1)
    bea = as_user("bea")
    bea.execute("update public.sessions set heard = 'changed by a student' where id = %s", (t1,))
    check("a student cannot write what the teacher heard", bea.rowcount == 0)
    fay = as_user("fay")
    fay.execute("select heard from public.sessions where id = %s", (t1,))
    check("everyone in the cohort reads what the teacher heard", (fay.fetchone() or [""])[0].startswith("Most of you"))
    dee = as_user("dee")
    dee.execute("select count(*) from public.sessions where id = %s", (t1,))
    check("someone outside the cohort cannot read what the teacher heard", dee.fetchone()[0] == 0)
    ben_agent = as_agent("ben")
    ben_agent.execute("update public.sessions set heard = 'from the agent' where id = %s", (t1,))
    check("a teacher's agent cannot write what the teacher heard", ben_agent.rowcount == 0)

    bea = as_user("bea")
    check("a builder can bring something back with their question and a mark of ready",
          attempt(bea, "insert into public.shares (cohort_id, user_id, kind, url, note, want_to_know, readiness) values (%s, %s, 'bring-back', 'https://bea.github.io/garden-swap', 'Round three', 'Does the list make sense without me there?', 'ready') returning id", (tc, people["bea"])))
    bb = last_rows[0][0]
    check("not yet must say what is missing",
          not attempt(bea, "insert into public.shares (cohort_id, user_id, kind, note, readiness) values (%s, %s, 'bring-back', 'Round', 'not-yet')", (tc, people["bea"])))
    check("not yet, with what is missing, is fine",
          attempt(bea, "insert into public.shares (cohort_id, user_id, kind, note, readiness, missing) values (%s, %s, 'bring-back', 'Round', 'not-yet', 'Only one round from my phone so far.') returning id", (tc, people["bea"])))
    bb_not_yet = last_rows[0][0]
    check("only a bring-back carries a mark of ready",
          not attempt(bea, "insert into public.shares (cohort_id, user_id, kind, note, readiness) values (%s, %s, 'for-feedback', 'Help', 'ready')", (tc, people["bea"])))
    check("a mark is ready or not yet, and nothing else (never a score)",
          not attempt(bea, "insert into public.shares (cohort_id, user_id, kind, note, readiness) values (%s, %s, 'bring-back', 'Round', '4')", (tc, people["bea"])))
    eve = as_user("eve")
    eve.execute("update public.shares set readiness = 'not-yet', missing = 'says eve' where id = %s", (bb,))
    check("a partner cannot change the builder's own mark", eve.rowcount == 0)
    agent = as_agent("bea")
    agent.execute("update public.shares set want_to_know = 'from the agent' where id = %s", (bb,))
    check("a builder's agent cannot write their question or their mark", agent.rowcount == 0)

    agent = as_agent("eve")
    check("a partner's agent cannot confirm for them",
          not attempt(agent, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["eve"], tc)))
    bea = as_user("bea")
    check("a builder cannot confirm their own bring-back",
          not attempt(bea, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["bea"], tc)))
    fay = as_user("fay")
    check("a classmate outside the builder's group cannot confirm it",
          not attempt(fay, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["fay"], tc)))
    dee = as_user("dee")
    check("someone outside the cohort cannot confirm",
          not attempt(dee, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["dee"], tc)))
    eve = as_user("eve")
    check("no one confirms a bring-back its builder marked not yet",
          not attempt(eve, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb_not_yet, people["eve"], tc)))
    check("no one confirms in someone else's name",
          not attempt(eve, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["fay"], tc)))
    check("a partner can confirm they saw it working on a device",
          attempt(eve, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["eve"], tc)))
    ben = as_user("ben")
    check("a teacher of the cohort can confirm too",
          attempt(ben, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["ben"], tc)))
    fay = as_user("fay")
    fay.execute("select count(*) from public.share_confirmations where share_id = %s", (bb,))
    check("the cohort sees who confirmed", fay.fetchone()[0] == 2)
    dee = as_user("dee")
    dee.execute("select count(*) from public.share_confirmations")
    check("someone outside the cohort sees no confirmations", dee.fetchone()[0] == 0)
    anon = as_user(None)
    anon.execute("select count(*) from public.share_confirmations")
    check("the public sees no confirmations", anon.fetchone()[0] == 0)
    bea = as_user("bea")
    bea.execute("delete from public.share_confirmations where share_id = %s and user_id = %s", (bb, people["eve"]))
    check("a builder cannot remove a partner's confirmation", bea.rowcount == 0)
    agent = as_agent("eve")
    agent.execute("delete from public.share_confirmations where share_id = %s", (bb,))
    check("a partner's agent cannot take a confirmation back", agent.rowcount == 0)
    eve = as_user("eve")
    eve.execute("delete from public.share_confirmations where share_id = %s and user_id = %s", (bb, people["eve"]))
    check("a partner can take their own confirmation back", eve.rowcount == 1)
    attempt(eve, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["eve"], tc))
    bea = as_user("bea")
    check("redoing is free: a builder can change ready to not yet",
          attempt(bea, "update public.shares set readiness = 'not-yet', missing = 'It breaks offline.' where id = %s returning id", (bb,)) and len(last_rows) == 1)
    su8 = conn.cursor(); su8.execute("reset role")
    su8.execute("select count(*) from public.share_confirmations where share_id = %s", (bb,))
    check("changing the mark clears what partners confirmed, so they can look again", su8.fetchone()[0] == 0)
    bea = as_user("bea")
    attempt(bea, "update public.shares set readiness = 'ready', missing = null where id = %s", (bb,))
    eve = as_user("eve")
    attempt(eve, "insert into public.share_confirmations (share_id, user_id, cohort_id) values (%s, %s, %s)", (bb, people["eve"], tc))
    eve.execute("select public.leave_cohort(%s)", (tc,))
    su8 = conn.cursor(); su8.execute("reset role")
    su8.execute("select count(*) from public.share_confirmations where user_id = %s", (people["eve"],))
    check("when someone leaves, the confirmations they gave leave with them", su8.fetchone()[0] == 0)

    # Follow-ups (migration 20261003130000): a note a teacher sends to one
    # student, readable by that student and the cohort's teachers only.
    # bea and eve are students in it, fay is a student elsewhere, dee
    # teaches another cohort, and anon is the public.
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('notes-test', 'Notes', %s, 'open') returning id", (people["ben"],))
    nc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (nc,))
    n1 = last_rows[0][0]
    for name in ["bea", "eve"]:
        cur = as_user(name)
        attempt(cur, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (nc, people[name]))
    ben = as_user("ben")
    check("a teacher can send a follow-up note to a student in the cohort",
          attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, session_id, body) values (%s, %s, %s, %s, 'Your question about sync is the right one. Bring it next week.') returning id", (nc, people["bea"], people["ben"], n1)))
    note = last_rows[0][0] if last_rows else None
    check("a note cannot be empty",
          not attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, '   ')", (nc, people["bea"], people["ben"])))
    check("a teacher cannot send a note in someone else's name",
          not attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'Hi')", (nc, people["bea"], people["dee"])))
    check("a teacher cannot send a note to someone who is not in the cohort",
          not attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'Hi')", (nc, people["fay"], people["ben"])))
    check("a note must be about a session of the same cohort",
          not attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, session_id, body) values (%s, %s, %s, %s, 'Hi')", (nc, people["bea"], people["ben"], t1)))
    ben.execute("update public.teacher_notes set body = 'Your question about sync is the right one. Bring it next week, please.' where id = %s", (note,))
    check("the teacher who wrote a note can correct its words", ben.rowcount == 1)
    su8 = conn.cursor(); su8.execute("reset role")
    su8.execute("select edited_at is not null from public.teacher_notes where id = %s", (note,))
    check("a corrected note records that it was edited", su8.fetchone()[0] is True)
    ben = as_user("ben")
    check("a correction cannot move a note to another student",
          not attempt(ben, "update public.teacher_notes set student_id = %s where id = %s", (people["eve"], note)))
    bea = as_user("bea")
    bea.execute("update public.teacher_notes set body = 'changed by bea' where id = %s", (note,))
    check("the student cannot rewrite a note sent to them", bea.rowcount == 0)
    ben_agent = as_agent("ben")
    ben_agent.execute("update public.teacher_notes set body = 'edited by the agent' where id = %s", (note,))
    check("a teacher's agent cannot edit a note", ben_agent.rowcount == 0)
    ben = as_user("ben")
    bea = as_user("bea")
    bea.execute("select body from public.teacher_notes where cohort_id = %s", (nc,))
    check("the student reads the note sent to them", [r[0] for r in bea.fetchall()] == ["Your question about sync is the right one. Bring it next week, please."])
    check("a student cannot send a note",
          not attempt(bea, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'From bea')", (nc, people["eve"], people["bea"])))
    eve = as_user("eve")
    eve.execute("select count(*) from public.teacher_notes")
    check("a classmate cannot read a note sent to someone else", eve.fetchone()[0] == 0)
    eve.execute("delete from public.teacher_notes where id = %s", (note,))
    check("a classmate cannot remove a note sent to someone else", eve.rowcount == 0)
    dee = as_user("dee")
    dee.execute("select count(*) from public.teacher_notes")
    check("a teacher of another cohort cannot read the notes", dee.fetchone()[0] == 0)
    check("a teacher of another cohort cannot send a note in this one",
          not attempt(dee, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'Hi')", (nc, people["bea"], people["dee"])))
    anon = as_user(None)
    anon.execute("select count(*) from public.teacher_notes")
    check("the public sees no notes", anon.fetchone()[0] == 0)
    ben = as_user("ben")
    ben.execute("select count(*) from public.teacher_notes where cohort_id = %s", (nc,))
    check("the cohort's teachers read the notes sent in it", ben.fetchone()[0] == 1)
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot send a note",
          not attempt(ben_agent, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'Written by the agent')", (nc, people["eve"], people["ben"])))
    ben_agent.execute("delete from public.teacher_notes where id = %s", (note,))
    check("a teacher's agent cannot take a note back", ben_agent.rowcount == 0)
    agent = as_agent("bea")
    agent.execute("select count(*) from public.teacher_notes where student_id = %s", (people["bea"],))
    check("a student's agent can read the notes sent to the student", agent.fetchone()[0] == 1)
    agent.execute("delete from public.teacher_notes where id = %s", (note,))
    check("a student's agent cannot remove a note", agent.rowcount == 0)
    bea = as_user("bea")
    bea.execute("delete from public.teacher_notes where id = %s", (note,))
    check("the student can remove a note sent to them", bea.rowcount == 1)
    ben = as_user("ben")
    attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'One for eve')", (nc, people["eve"], people["ben"]))
    attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'One more for bea') returning id", (nc, people["bea"], people["ben"]))
    bea_note = last_rows[0][0]
    ben.execute("delete from public.teacher_notes where id = %s", (bea_note,))
    check("the teacher who sent a note can take it back", ben.rowcount == 1)
    attempt(ben, "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'Again for bea')", (nc, people["bea"], people["ben"]))
    eve = as_user("eve")
    eve.execute("select public.leave_cohort(%s)", (nc,))
    su9 = conn.cursor(); su9.execute("reset role")
    su9.execute("select count(*) from public.teacher_notes where student_id = %s", (people["eve"],))
    check("when a student leaves, they keep the notes sent to them", su9.fetchone()[0] == 1)
    eve = as_user("eve")
    eve.execute("select count(*) from public.teacher_notes where student_id = %s", (people["eve"],))
    check("after leaving, the student can still read their notes", eve.fetchone()[0] == 1)
    ben = as_user("ben")
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (nc,))
    su9 = conn.cursor(); su9.execute("reset role")
    su9.execute("select count(*) from public.teacher_notes where cohort_id = %s", (nc,))
    check("when the cohort is finished, its notes are kept", su9.fetchone()[0] == 2)

    # Live signals (migration 20261003140000): rooms, come back, a card,
    # who is on stage, and "recording now". Ben teaches; bea, eve, and fay are
    # in the cohort; dee teaches another cohort; anon is the public.
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('signals-test', 'Signals', %s, 'open') returning id", (people["ben"],))
    sc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (sc,))
    ss1 = last_rows[0][0]
    for name in ["bea", "eve", "fay"]:
        cur = as_user(name)
        attempt(cur, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (sc, people[name]))
    send = "insert into public.live_signals (cohort_id, session_id, created_by, kind, body, people, ends_at) values (%s, %s, %s, %s, %s, %s::uuid[], now() + %s::interval) returning id"

    def sig(who, kind, body=None, ppl=None, ends=None, session=None, by=None):
        return attempt(who, send, (sc, session or ss1, people[by or "ben"], kind, body, ppl, ends))

    ben = as_user("ben")
    check("a teacher can send everyone to their rooms with a time to come back", sig(ben, "rooms", ends="25 minutes"))
    rooms_sig = last_rows[0][0]
    check("a teacher can show a card in their own words, with a countdown",
          sig(ben, "card", body="You have 5 minutes of worktime left", ends="5 minutes"))
    card_sig = last_rows[0][0]
    check("a card must have words", not sig(ben, "card", body="   "))
    check("only a card has words", not sig(ben, "together", body="hello"))
    check("a countdown cannot end in the past", not sig(ben, "rooms", ends="-1 minute"))
    check("a countdown ends within four hours", not sig(ben, "card", body="Long", ends="5 hours"))
    check("only rooms and a card count down", not sig(ben, "recording", ends="10 minutes"))
    check("a teacher can put people from the cohort on stage",
          sig(ben, "stage", ppl="{%s,%s}" % (people["bea"], people["eve"])))
    stage_sig = last_rows[0][0]
    check("the stage names only people in the cohort",
          not sig(ben, "stage", ppl="{%s}" % people["dee"]))
    check("the stage names each person once",
          not sig(ben, "stage", ppl="{%s,%s}" % (people["bea"], people["bea"])))
    check("the stage holds at most three people",
          not sig(ben, "stage", ppl="{%s,%s,%s,%s}" % (people["bea"], people["eve"], people["ben"], people["fay"])))
    check("only the stage names people", not sig(ben, "card", body="Hi", ppl="{%s}" % people["bea"]))
    check("a teacher can say the recording is running", sig(ben, "recording"))
    rec_sig = last_rows[0][0]
    check("a teacher sends signals only in their own name", not sig(ben, "together", by="bea"))
    check("a signal belongs to one of the cohort's own sessions", not sig(ben, "together", session=other_session))

    bea = as_user("bea")
    check("a student cannot send a signal", not sig(bea, "together", by="bea"))
    dee = as_user("dee")
    check("a teacher of another cohort cannot send a signal here", not sig(dee, "together", by="dee"))
    bea = as_user("bea")
    bea.execute("select count(*) from public.live_signals where cohort_id = %s", (sc,))
    check("everyone in the cohort sees the signals", bea.fetchone()[0] == 4)
    dee = as_user("dee")
    dee.execute("select count(*) from public.live_signals where cohort_id = %s", (sc,))
    check("someone outside the cohort sees none of its signals", dee.fetchone()[0] == 0)
    anon = as_user(None)
    anon.execute("select count(*) from public.live_signals")
    check("the public sees no signals", anon.fetchone()[0] == 0)
    bea = as_user("bea")
    bea.execute("update public.live_signals set cleared_at = now() where id = %s", (rooms_sig,))
    check("a student cannot clear a signal", bea.rowcount == 0)
    bea.execute("delete from public.live_signals where id = %s", (card_sig,))
    check("a student cannot delete a signal", bea.rowcount == 0)

    ben = as_user("ben")
    check("a teacher can give the rooms five more minutes",
          attempt(ben, "update public.live_signals set ends_at = ends_at + interval '5 minutes' where id = %s returning id", (rooms_sig,)) and len(last_rows) == 1)
    check("a moved countdown still ends in the future",
          not attempt(ben, "update public.live_signals set ends_at = now() - interval '1 minute' where id = %s", (rooms_sig,)))
    check("a card's words cannot change once it is shown",
          not attempt(ben, "update public.live_signals set body = 'Something else' where id = %s", (card_sig,)))
    check("a teacher can take a card down",
          attempt(ben, "update public.live_signals set cleared_at = '2000-01-01' where id = %s returning cleared_at > '2001-01-01'", (card_sig,)) and last_rows == [(True,)])
    check("a cleared signal stays cleared",
          not attempt(ben, "update public.live_signals set cleared_at = null where id = %s", (card_sig,)))

    agent = as_agent("bea")
    agent.execute("select count(*) from public.live_signals where cohort_id = %s", (sc,))
    check("a student's agent can read the signals", agent.fetchone()[0] == 4)
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot send a signal", not sig(ben_agent, "together"))
    ben_agent.execute("update public.live_signals set cleared_at = now() where id = %s", (rec_sig,))
    check("a teacher's agent cannot clear a signal", ben_agent.rowcount == 0)
    ben_agent.execute("delete from public.live_signals where id = %s", (rec_sig,))
    check("a teacher's agent cannot delete a signal", ben_agent.rowcount == 0)

    # Saved cards are the teacher's own.
    ben = as_user("ben")
    check("a teacher can save a card to reuse",
          attempt(ben, "insert into public.card_presets (user_id, body, minutes) values (%s, 'You have 5 minutes of worktime left', 5) returning id", (people["ben"],)))
    preset = last_rows[0][0]
    check("a saved card has words",
          not attempt(ben, "insert into public.card_presets (user_id, body) values (%s, ' ')", (people["ben"],)))
    bea = as_user("bea")
    check("a student cannot save cards",
          not attempt(bea, "insert into public.card_presets (user_id, body) values (%s, 'Mine')", (people["bea"],)))
    check("no one saves a card in someone else's name",
          not attempt(as_user("dee"), "insert into public.card_presets (user_id, body) values (%s, 'Yours')", (people["ben"],)))
    dee = as_user("dee")
    dee.execute("select count(*) from public.card_presets")
    check("another teacher cannot see someone's saved cards", dee.fetchone()[0] == 0)
    bea = as_user("bea")
    bea.execute("select count(*) from public.card_presets")
    check("a student cannot see a teacher's saved cards", bea.fetchone()[0] == 0)
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot save a card",
          not attempt(ben_agent, "insert into public.card_presets (user_id, body) values (%s, 'From the agent')", (people["ben"],)))
    ben_agent.execute("delete from public.card_presets where id = %s", (preset,))
    check("a teacher's agent cannot remove a saved card", ben_agent.rowcount == 0)
    ben = as_user("ben")
    ben.execute("delete from public.card_presets where id = %s", (preset,))
    check("a teacher can remove a saved card", ben.rowcount == 1)

    # Kept only as long as the session needs it.
    eve = as_user("eve")
    eve.execute("select public.leave_cohort(%s)", (sc,))
    su9 = conn.cursor(); su9.execute("reset role")
    su9.execute("select count(*) from public.live_signals where id = %s", (stage_sig,))
    check("when someone leaves, a stage that names them goes", su9.fetchone()[0] == 0)
    ben = as_user("ben")
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (sc,))
    su9 = conn.cursor(); su9.execute("reset role")
    su9.execute("select count(*) from public.live_signals where cohort_id = %s", (sc,))
    check("when the cohort is finished, its signals are deleted", su9.fetchone()[0] == 0)



    # The board (migration 20261003150000): drawn on by the cohort, saved
    # element by element, locked and cleared only by teachers, never
    # written by an agent, and gone when the cohort finishes. bea and eve
    # are a group, fay is a classmate outside it, dee teaches elsewhere.
    import json, time
    def el(eid, version, nonce, index="a0", deleted=False, updated=None, text=None):
        e = {"id": eid, "type": "rectangle", "version": version, "versionNonce": nonce, "index": index,
             "isDeleted": deleted, "updated": updated if updated is not None else int(time.time() * 1000)}
        if text:
            e["customData"] = {"note": text}
        return e
    def ids(cur, board):
        cur.execute("select scene from public.boards where id = %s", (board,))
        row = cur.fetchone()
        return [(e["id"], e["version"]) for e in row[0]["elements"]] if row else None
    def topic_is(cur, t):
        cur.execute("select set_config('realtime.topic', %s, false)", (t,))
    def can_send(cur, t, extension="broadcast"):
        topic_is(cur, t)
        return attempt(cur, "insert into realtime.messages (topic, extension, event, payload) values (%s, %s, 'scene', '{}')", (t, extension))
    def can_listen(name, t):
        # Every cursor shares one connection, so the person is set again
        # after the stand-in message is written.
        sur = conn.cursor(); sur.execute("reset role")
        sur.execute("insert into realtime.messages (topic, extension, event, payload) values (%s, 'broadcast', 'scene', '{}')", (t,))
        cur = as_user(name)
        topic_is(cur, t)
        cur.execute("select count(*) from realtime.messages where topic = %s", (t,))
        return cur.fetchone()[0] > 0

    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('board-test', 'Board', %s, 'open') returning id", (people["ben"],))
    bc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (bc,))
    b1 = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 2) returning id", (bc,))
    b2 = last_rows[0][0]
    for name in ["bea", "eve", "fay"]:
        cur = as_user(name)
        attempt(cur, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (bc, people[name]))
    ben = as_user("ben")
    attempt(ben, "insert into public.groups (cohort_id, name) values (%s, 'Board trio') returning id", (bc,))
    bg = last_rows[0][0]
    attempt(ben, "insert into public.group_members (group_id, user_id) values (%s, %s), (%s, %s)", (bg, people["bea"], bg, people["eve"]))

    dee = as_user("dee")
    dee.execute("select count(*) from public.open_board(%s, %s, null)", (bc, b1))
    check("someone outside the cohort cannot open its board", dee.fetchone()[0] == 0)
    agent = as_agent("bea")
    check("a student's agent cannot open a new board",
          attempt(agent, "select id from public.open_board(%s, %s, null)", (bc, b1)) and last_rows == [])
    bea = as_user("bea")
    check("anyone in the cohort opens the session's board, made on first arrival",
          attempt(bea, "select id, generation, locked from public.open_board(%s, %s, null)", (bc, b1)) and len(last_rows) == 1)
    board = last_rows[0][0]
    eve = as_user("eve")
    eve.execute("select id from public.open_board(%s, %s, null)", (bc, b1))
    check("the second person to arrive gets the same board", eve.fetchall() == [(board,)])
    check("a board starts empty, not someone's drawing",
          not attempt(eve, "insert into public.boards (cohort_id, session_id, created_by, scene) values (%s, %s, %s, %s)",
                      (bc, b2, people["eve"], json.dumps({"elements": [el("x", 1, 1)]}))))
    check("a board belongs to a session of its own cohort",
          not attempt(eve, "insert into public.boards (cohort_id, session_id, created_by) values (%s, %s, %s)", (bc, s1, people["eve"])))

    # Pages on the board (R13, migration 20261005030000): files at
    # '<cohort>/<board>/<file>' in the private 'board-files' bucket.
    def add_file(cur, name):
        return attempt(cur, "insert into storage.objects (bucket_id, name, owner) values ('board-files', %s, auth.uid())", (name,))
    def sees_file(cur, name):
        cur.execute("select count(*) from storage.objects where bucket_id = 'board-files' and name = %s", (name,))
        return cur.fetchone()[0] > 0
    fpath = "%s/%s/page-1.png" % (bc, board)
    check("someone who can draw on the board adds a page to it", add_file(as_user("bea"), fpath))
    check("a classmate in the cohort sees the page", sees_file(as_user("fay"), fpath))
    check("someone outside the cohort does not", not sees_file(as_user("dee"), fpath))
    check("an agent cannot add a page", not add_file(as_agent("bea"), "%s/%s/page-2.png" % (bc, board)))
    check("a page cannot claim another cohort's folder", not add_file(as_user("bea"), "%s/%s/page-3.png" % (people["dee"], board)))
    check("a page must sit in a board's folder", not add_file(as_user("bea"), "%s/page-4.png" % (bc,)))
    as_user("ben").execute("update public.boards set locked = true where id = %s", (board,))
    check("a locked board takes pages only from a teacher",
          not add_file(as_user("bea"), "%s/%s/page-5.png" % (bc, board)) and add_file(as_user("ben"), "%s/%s/page-6.png" % (bc, board)))
    as_user("ben").execute("update public.boards set locked = false where id = %s", (board,))
    check("a student cannot remove a page", not attempt(as_user("bea"), "delete from storage.objects where name = %s returning name", (fpath,)) or last_rows == [])
    check("a teacher of the cohort can", attempt(as_user("ben"), "delete from storage.objects where name = %s returning name", (fpath,)) and last_rows == [(fpath,)])

    bea = as_user("bea")
    check("a student can save what they drew",
          attempt(bea, "select saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("r1", 3, 50, "a0"), el("r2", 1, 9, "a1")]))) and last_rows == [(True,)])
    eve = as_user("eve")
    attempt(eve, "select saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("r1", 2, 10, "a0"), el("c1", 1, 4, "a2")])))
    check("a save merges element by element: a classmate's older copy never erases a newer one",
          ids(eve, board) == [("r1", 3), ("r2", 1), ("c1", 1)])
    attempt(eve, "select saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("r2", 4, 9, "a1")])))
    attempt(eve, "select saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("r2", 4, 2, "a1", text="lower nonce")])))
    eve.execute("select e from public.boards, jsonb_array_elements(scene -> 'elements') e where id = %s and e ->> 'id' = 'r2'", (board,))
    check("two edits at the same version settle the way Excalidraw settles them (the lower versionNonce)",
          eve.fetchone()[0].get("customData", {}).get("note") == "lower nonce")
    long_ago = int(time.time() * 1000) - 2 * 86400000
    attempt(eve, "select saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("c1", 2, 4, "a2", deleted=True, updated=long_ago)])))
    check("an element erased more than a day ago is dropped from the saved board", ids(eve, board) == [("r1", 3), ("r2", 4)])
    fay = as_user("fay")
    fay.execute("select count(*) from public.boards where id = %s", (board,))
    check("everyone in the cohort sees the session's board", fay.fetchone()[0] == 1)
    dee = as_user("dee")
    dee.execute("select count(*) from public.boards")
    check("someone outside the cohort sees no boards", dee.fetchone()[0] == 0)
    dee.execute("select generation, saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("d1", 1, 1)])))
    check("someone outside the cohort cannot draw on it", dee.fetchall() == [(None, False)] and ids(as_user("ben"), board) == [("r1", 3), ("r2", 4)])
    anon = as_user(None)
    check("the public cannot read a board", not attempt(anon, "select count(*) from public.boards") or last_rows == [(0,)])
    check("the public cannot save a board", not attempt(anon, "select public.save_board(%s, 0, '[]')", (board,)))

    agent = as_agent("bea")
    agent.execute("select count(*) from public.boards where id = %s", (board,))
    check("a student's agent can read the board", agent.fetchone()[0] == 1)
    agent.execute("select generation, saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("a1", 1, 1)])))
    check("a student's agent cannot draw on the board", agent.fetchall() == [(None, False)] and len(ids(as_user("ben"), board)) == 2)
    agent = as_agent("bea")
    agent.execute("update public.boards set scene = '{\"elements\": []}' where id = %s", (board,))
    check("a student's agent cannot write the board directly", agent.rowcount == 0)
    agent.execute("delete from public.boards where id = %s", (board,))
    check("a student's agent cannot delete a board", agent.rowcount == 0)
    ben_agent = as_agent("ben")
    ben_agent.execute("update public.boards set locked = true where id = %s", (board,))
    check("a teacher's agent cannot lock a board", ben_agent.rowcount == 0)

    bea = as_user("bea")
    check("a student cannot lock the board", not attempt(bea, "update public.boards set locked = true where id = %s", (board,)))
    check("a student cannot clear the board", not attempt(bea, "update public.boards set generation = 1, scene = '{\"elements\": []}' where id = %s", (board,)))
    check("a board cannot move to another session", not attempt(bea, "update public.boards set session_id = %s where id = %s", (b2, board)))
    ben = as_user("ben")
    check("a teacher can lock the board", attempt(ben, "update public.boards set locked = true where id = %s returning locked", (board,)) and last_rows == [(True,)])
    bea = as_user("bea")
    bea.execute("select generation, saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("r1", 9, 1)])))
    check("no one but a teacher draws on a locked board", bea.fetchall() == [(None, False)] and ids(bea, board) == [("r1", 3), ("r2", 4)])
    fay = as_user("fay")
    fay.execute("select count(*) from public.boards where id = %s", (board,))
    check("a locked board can still be read, and so downloaded", fay.fetchone()[0] == 1)
    ben = as_user("ben")
    check("a teacher can still draw on a locked board",
          attempt(ben, "select saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("t1", 1, 1, "a3")]))) and last_rows == [(True,)])
    check("a clear must empty the board", not attempt(ben, "update public.boards set generation = 1 where id = %s", (board,)))
    check("a clear moves one generation at a time", not attempt(ben, "update public.boards set generation = 5, scene = '{\"elements\": []}' where id = %s", (board,)))
    check("a teacher can clear the board and unlock it",
          attempt(ben, "update public.boards set generation = 1, scene = '{\"elements\": []}', locked = false where id = %s returning generation", (board,)) and last_rows == [(1,)])
    eve = as_user("eve")
    eve.execute("select generation, saved from public.save_board(%s, 0, %s)", (board, json.dumps([el("r1", 3, 50, "a0")])))
    check("a save from before the clear cannot bring the old drawing back", eve.fetchall() == [(1, False)] and ids(eve, board) == [])

    bea = as_user("bea")
    check("only a teacher makes a group's board",
          attempt(bea, "select id from public.open_board(%s, %s, %s)", (bc, b1, bg)) and last_rows == [])
    ben = as_user("ben")
    check("a teacher makes a board for a group",
          attempt(ben, "select id from public.open_board(%s, %s, %s)", (bc, b1, bg)) and len(last_rows) == 1)
    gboard = last_rows[0][0]
    check("a group's board must be for a group in the cohort",
          not attempt(ben, "insert into public.boards (cohort_id, session_id, group_id, created_by) values (%s, %s, %s, %s)", (bc, b2, ga, people["ben"])))
    bea = as_user("bea")
    bea.execute("select id from public.open_board(%s, %s, %s)", (bc, b1, bg))
    check("the group opens its board once the teacher has made it", bea.fetchall() == [(gboard,)])
    check("the group draws on its board",
          attempt(bea, "select saved from public.save_board(%s, 0, %s)", (gboard, json.dumps([el("g1", 1, 1)]))) and last_rows == [(True,)])
    fay = as_user("fay")
    fay.execute("select count(*) from public.boards where id = %s", (gboard,))
    check("a classmate outside the group cannot see the group's board", fay.fetchone()[0] == 0)
    fay.execute("select generation, saved from public.save_board(%s, 0, %s)", (gboard, json.dumps([el("f1", 1, 1)])))
    check("a classmate outside the group cannot draw on it", fay.fetchall() == [(None, False)])

    # Each part its own board (Ben, December 5, 2026; migration
    # 20261209010000): an On the board part's board is keyed by the part.
    ben = as_user("ben")
    part_scene = "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, %s, 'design', %s, 5, '{}'::jsonb) returning id"
    attempt(ben, part_scene, (bc, b1, 60, "Board one"))
    pp1 = last_rows[0][0]
    attempt(ben, part_scene, (bc, b1, 61, "Board two"))
    pp2 = last_rows[0][0]
    attempt(ben, part_scene, (bc, b2, 60, "Next week's board"))
    pp3 = last_rows[0][0]
    bea = as_user("bea")
    check("a board per part: anyone in the cohort opens a part's board, apart from the session's own",
          attempt(bea, "select id from public.open_board(%s, %s, null, %s)", (bc, b1, pp1)) and len(last_rows) == 1 and last_rows[0][0] != board)
    pboard1 = last_rows[0][0] if last_rows else None
    eve = as_user("eve")
    eve.execute("select id from public.open_board(%s, %s, null, %s)", (bc, b1, pp1))
    check("a board per part: the second person on a part gets that part's board", eve.fetchall() == [(pboard1,)])
    check("a board per part: a second part opens a board of its own",
          attempt(eve, "select id from public.open_board(%s, %s, null, %s)", (bc, b1, pp2)) and len(last_rows) == 1 and last_rows[0][0] not in (pboard1, board))
    pboard2 = last_rows[0][0] if last_rows else None
    attempt(bea, "select saved from public.save_board(%s, 0, %s)", (pboard1, json.dumps([el("pp1", 1, 1)])))
    check("a board per part: drawing on one part leaves the next part's board empty", pboard2 is not None and ids(eve, pboard2) == [])
    eve.execute("select id from public.open_board(%s, %s, null, %s)", (bc, b1, pp1))
    check("a board per part: going back to a part brings its board back", eve.fetchall() == [(pboard1,)] and ids(eve, pboard1) == [("pp1", 1)])
    eve.execute("select id from public.open_board(%s, %s, null)", (bc, b1))
    check("a board per part: a link with no part still opens the session's own board", eve.fetchall() == [(board,)])
    check("a board per part: a part of another session opens nothing",
          attempt(bea, "select id from public.open_board(%s, %s, null, %s)", (bc, b1, pp3)) and last_rows == [])
    check("a board per part: a board cannot be made for a part of another session",
          not attempt(bea, "insert into public.boards (cohort_id, session_id, part_key, created_by) values (%s, %s, %s, %s)", (bc, b1, pp3, people["bea"])))
    check("a board per part: a part has one board",
          not attempt(bea, "insert into public.boards (cohort_id, session_id, part_key, created_by) values (%s, %s, %s, %s)", (bc, b1, pp1, people["bea"])))
    check("a board per part: a board stays with its part",
          not attempt(as_user("ben"), "update public.boards set part_key = %s where id = %s", (pp2, pboard1)))
    ben = as_user("ben")
    ben.execute("select id from public.open_board(%s, %s, %s, %s)", (bc, b1, bg, pp1))
    check("a board per part: a room's board ignores a part, one board per room", ben.fetchall() == [(gboard,)])
    check("a board per part: a room's board never takes a part key",
          not attempt(as_user("ben"), "insert into public.boards (cohort_id, session_id, group_id, part_key, created_by) values (%s, %s, %s, %s, %s)", (bc, b2, bg, pp3, people["ben"])))

    # The live strokes: Realtime's private channels, checked against
    # realtime.messages with the channel's name.
    t_main, t_group = "board:" + str(board), "board:" + str(gboard)
    check("everyone in the cohort can listen to the session's board", can_listen("fay", t_main))
    check("someone outside the cohort cannot listen to it", not can_listen("dee", t_main))
    check("the public cannot listen to it", not attempt(as_user(None), "select count(*) from realtime.messages") or last_rows == [(0,)])
    check("a classmate outside a group cannot listen to the group's board", not can_listen("fay", t_group))
    check("the group can listen to its board", can_listen("eve", t_group))
    check("a student can send strokes to the session's board", can_send(as_user("bea"), t_main))
    check("someone outside the cohort cannot send strokes", not can_send(as_user("dee"), t_main))
    check("a classmate outside a group cannot send strokes to its board", not can_send(as_user("fay"), t_group))
    check("a student's agent cannot send strokes", not can_send(as_agent("bea"), t_main))
    check("a student's agent cannot say it is here", not can_send(as_agent("bea"), t_main, "presence"))
    check("the rules name only board channels", not can_send(as_user("bea"), "live:" + str(bc)) and not can_send(as_user("bea"), "board:not-a-board"))
    ben = as_user("ben")
    ben.execute("update public.boards set locked = true where id = %s", (board,))
    check("no one but a teacher sends strokes to a locked board", not can_send(as_user("bea"), t_main) and can_send(as_user("ben"), t_main))
    check("on a locked board, people can still say they are here", can_send(as_user("bea"), t_main, "presence"))

    # The session's thread (migration 20261003170000): a teacher records
    # which GitHub discussion is this session's, and no one else does.
    bea = as_user("bea")
    bea.execute("update public.sessions set discussion_number = 7 where id = %s", (b1,))
    check("a student cannot set the session's thread", bea.rowcount == 0)
    agent = as_agent("ben")
    agent.execute("update public.sessions set discussion_number = 7 where id = %s", (b1,))
    check("a teacher's agent cannot set the session's thread", agent.rowcount == 0)
    dee = as_user("dee")
    dee.execute("update public.sessions set discussion_number = 7 where id = %s", (b1,))
    check("someone outside the cohort cannot set the session's thread", dee.rowcount == 0)
    ben = as_user("ben")
    check("a teacher sets the session's thread",
          attempt(ben, "update public.sessions set discussion_number = 7 where id = %s returning discussion_number", (b1,)) and last_rows == [(7,)])
    check("one thread belongs to one session",
          not attempt(ben, "update public.sessions set discussion_number = 7 where id = %s", (b2,)))
    check("a thread's number is a real one", not attempt(ben, "update public.sessions set discussion_number = 0 where id = %s", (b2,)))
    fay = as_user("fay")
    fay.execute("select discussion_number from public.sessions where id = %s", (b1,))
    check("everyone in the cohort reads which thread is the session's", fay.fetchall() == [(7,)])
    # The in-class chat (R15, migration 20261005040000): its own
    # discussion, set by a teacher alone, and one per session.
    def chat_of(name, sid):
        cur = as_user(name); cur.execute("select chat_number from public.sessions where id = %s", (sid,)); return cur.fetchall()
    as_user("bea").execute("update public.sessions set chat_number = 8 where id = %s", (b1,))
    check("a student cannot set the session's in-class chat", chat_of("ben", b1) == [(None,)])
    as_agent("ben").execute("update public.sessions set chat_number = 8 where id = %s", (b1,))
    check("a teacher's agent cannot either", chat_of("ben", b1) == [(None,)])
    check("a teacher sets the session's in-class chat",
          attempt(as_user("ben"), "update public.sessions set chat_number = 8 where id = %s returning chat_number", (b1,)) and last_rows == [(8,)])
    check("one chat belongs to one session", not attempt(as_user("ben"), "update public.sessions set chat_number = 8 where id = %s", (b2,)))
    check("everyone in the cohort reads which discussion is the chat", chat_of("fay", b1) == [(8,)])

    ben = as_user("ben")
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (bc,))
    su9 = conn.cursor(); su9.execute("reset role")
    su9.execute("select count(*) from public.boards where cohort_id = %s", (bc,))
    check("when the cohort is finished, its boards are deleted", su9.fetchone()[0] == 0)

    # The room board (migration 20261003180000): each group's step, whose
    # turn it is, and "we would like the teacher", moved by the group and
    # its teachers, read by the cohort, never written by an agent, and
    # gone when the cohort finishes. bea and eve are a group, fay is in
    # another, dee teaches elsewhere.
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('room-test', 'Rooms', %s, 'open') returning id", (people["ben"],))
    rc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (rc,))
    r1 = last_rows[0][0]
    for name in ["bea", "eve", "fay"]:
        cur = as_user(name)
        attempt(cur, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (rc, people[name]))
    ben = as_user("ben")
    attempt(ben, "insert into public.groups (cohort_id, name) values (%s, 'Room trio') returning id", (rc,))
    rg = last_rows[0][0]
    attempt(ben, "insert into public.groups (cohort_id, name) values (%s, 'Other trio') returning id", (rc,))
    rg2 = last_rows[0][0]
    attempt(ben, "insert into public.group_members (group_id, user_id) values (%s, %s), (%s, %s), (%s, %s)",
            (rg, people["bea"], rg, people["eve"], rg2, people["fay"]))
    check("a teacher records a group's room in the Meet API",
          attempt(ben, "update public.groups set meet_space = 'spaces/abc-DEF_1' where id = %s returning meet_space", (rg,)) and last_rows == [("spaces/abc-DEF_1",)])
    check("a room's API name must look like one",
          not attempt(ben, "update public.groups set meet_space = 'https://meet.google.com/abc' where id = %s", (rg,)))
    bea = as_user("bea")
    check("a student cannot change their group's room",
          attempt(bea, "update public.groups set meet_space = 'spaces/mine' where id = %s returning id", (rg,)) and last_rows == [])

    move = "insert into public.live_room_state (cohort_id, session_id, group_id, step, presenter) values (%s, %s, %s, %s, %s) on conflict (session_id, group_id) do update set step = excluded.step, presenter = excluded.presenter returning step, updated_by"
    bea = as_user("bea")
    check("someone in a group moves its step",
          attempt(bea, move, (rc, r1, rg, 1, people["bea"])) and last_rows == [(1, people["bea"])])
    eve = as_user("eve")
    check("anyone else in the group moves it on",
          attempt(eve, move, (rc, r1, rg, 2, people["bea"])) and last_rows == [(2, people["eve"])])
    fay = as_user("fay")
    check("someone in another group cannot move this group's step", not attempt(fay, move, (rc, r1, rg, 3, people["bea"])))
    check("a turn belongs to someone in the group", not attempt(eve, move, (rc, r1, rg, 0, people["fay"])))
    check("a step is one of the turn's steps", not attempt(eve, move, (rc, r1, rg, 40, people["bea"])))
    check("a group's place belongs to a session of its own cohort", not attempt(eve, move, (rc, s1, rg, 0, people["bea"])))
    check("a group's place belongs to a group of its own cohort", not attempt(as_user("ben"), move, (rc, r1, bg, 0, None)))
    dee = as_user("dee")
    check("someone outside the cohort cannot move a group", not attempt(dee, move, (rc, r1, rg, 0, None)))
    agent = as_agent("eve")
    check("a student's agent cannot move their group", not attempt(agent, move, (rc, r1, rg, 3, people["bea"])))
    fay = as_user("fay")
    fay.execute("select step from public.live_room_state where group_id = %s", (rg,))
    check("everyone in the cohort sees where each group is", fay.fetchall() == [(2,)])
    dee = as_user("dee")
    dee.execute("select count(*) from public.live_room_state")
    check("someone outside the cohort sees no rooms", dee.fetchone()[0] == 0)
    check("the public cannot see the rooms",
          not attempt(as_user(None), "select count(*) from public.live_room_state") or last_rows == [(0,)])

    eve = as_user("eve")
    eve.execute("update public.live_room_state set help_at = '2000-01-01' where group_id = %s returning help_at > now() - interval '1 minute'", (rg,))
    check("asking for the teacher is stamped with the database's clock", eve.fetchall() == [(True,)])
    eve.execute("select help_at from public.live_room_state where group_id = %s", (rg,))
    asked = eve.fetchone()[0]
    bea = as_user("bea")
    bea.execute("update public.live_room_state set help_at = now() + interval '1 day' where group_id = %s returning help_at", (rg,))
    check("asking again keeps the first time", bea.fetchall() == [(asked,)])
    fay = as_user("fay")
    check("someone in another group cannot take the request back",
          attempt(fay, "update public.live_room_state set help_at = null where group_id = %s returning group_id", (rg,)) and last_rows == [])
    ben = as_user("ben")
    check("the teacher says they are there, which clears the request",
          attempt(ben, "update public.live_room_state set help_at = null where group_id = %s returning help_at, updated_by", (rg,)) and last_rows == [(None, people["ben"])])
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot move a group",
          not attempt(ben_agent, "update public.live_room_state set step = 4 where group_id = %s returning step", (rg,)) or last_rows == [])
    ben = as_user("ben")
    check("a room's place cannot move to another group",
          not attempt(ben, "update public.live_room_state set group_id = %s where group_id = %s", (rg2, rg)))

    # The room's own clock (migration 20261004090000): set by the database
    # when the step or the presenter changes, and by nothing else.
    def clock_of(name):
        cur = as_user(name)
        cur.execute("select step_started_at from public.live_room_state where group_id = %s", (rg,))
        return cur.fetchone()[0]
    started = clock_of("bea")
    check("a room's step has a clock from the database", started is not None)
    attempt(as_user("eve"), "update public.live_room_state set help_at = now() where group_id = %s returning group_id", (rg,))
    check("asking for the teacher leaves the step's clock alone", clock_of("bea") == started)
    attempt(as_user("eve"), "update public.live_room_state set step_started_at = '2000-01-01' where group_id = %s returning group_id", (rg,))
    check("no one can set a room's clock themselves", clock_of("bea") == started)
    # The tests run in one transaction, where now() stands still, so the
    # clock is set back by hand (as the database's owner) before each move.
    def set_back():
        su_clock = conn.cursor(); su_clock.execute("reset role")
        su_clock.execute("alter table public.live_room_state disable trigger live_room_state_step_clock")
        su_clock.execute("update public.live_room_state set step_started_at = '2000-01-01' where group_id = %s", (rg,))
        su_clock.execute("alter table public.live_room_state enable trigger live_room_state_step_clock")
    set_back()
    attempt(as_user("bea"), "update public.live_room_state set step = 3 where group_id = %s returning step", (rg,))
    check("moving to the next step starts its clock again", clock_of("bea").year > 2000)
    set_back()
    attempt(as_user("bea"), "update public.live_room_state set presenter = %s where group_id = %s returning step", (people["eve"], rg))
    check("so does the next person's turn", clock_of("bea").year > 2000)
    attempt(as_user("bea"), "update public.live_room_state set presenter = %s where group_id = %s returning step", (people["bea"], rg))
    bea = as_user("bea")
    check("a student cannot delete a group's place",
          attempt(bea, "delete from public.live_room_state where group_id = %s returning group_id", (rg,)) and last_rows == [])

    ben = as_user("ben")
    ben.execute("delete from public.group_members where group_id = %s and user_id = %s", (rg, people["bea"]))
    ben.execute("select presenter from public.live_room_state where group_id = %s", (rg,))
    check("someone who leaves a group is no longer named as presenting", ben.fetchall() == [(None,)])
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (rc,))
    su9 = conn.cursor(); su9.execute("reset role")
    su9.execute("select count(*) from public.live_room_state where cohort_id = %s", (rc,))
    check("when the cohort is finished, where each group was is deleted", su9.fetchone()[0] == 0)

    # The teacher's talk share (migration 20261003190000): one number per
    # session, saved by a teacher of the cohort, read by the cohort, never
    # written by an agent or a student, and gone when the cohort finishes.
    # "talk" is a signal like "recording". bea is a student, dee teaches
    # elsewhere and is not in the cohort.
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('talk-test', 'Talk', %s, 'open') returning id", (people["ben"],))
    tc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1), (%s, 2) returning id", (tc, tc))
    t1, t2 = last_rows[0][0], last_rows[1][0]
    bea = as_user("bea")
    attempt(bea, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (tc, people["bea"]))
    ben = as_user("ben")
    check("a teacher can tell everyone they are measuring their talk",
          attempt(ben, "insert into public.live_signals (cohort_id, session_id, created_by, kind) values (%s, %s, %s, 'talk') returning id", (tc, t1, people["ben"])))
    check("measuring talk names nobody",
          not attempt(ben, "insert into public.live_signals (cohort_id, session_id, created_by, kind, people) values (%s, %s, %s, 'talk', %s::uuid[])", (tc, t1, people["ben"], "{%s}" % people["bea"])))
    note = "insert into public.session_notes (session_id, cohort_id, teacher_talk_share) values (%s, %s, %s) returning teacher_talk_share, saved_by"
    check("a teacher saves their own talk share for a session, in their name",
          attempt(ben, note + "", (t1, tc, 0.41)) and str(last_rows[0][0]) == "0.410" and last_rows[0][1] == people["ben"])
    check("a share is between 0 and 1", not attempt(ben, note, (t2, tc, 1.2)))
    check("a session has one share", not attempt(ben, note, (t1, tc, 0.5)))
    check("a teacher can correct the share",
          attempt(ben, "update public.session_notes set teacher_talk_share = 0.38 where session_id = %s returning teacher_talk_share", (t1,)) and str(last_rows[0][0]) == "0.380")
    check("a share stays with its session",
          not attempt(ben, "update public.session_notes set session_id = %s where session_id = %s", (t2, t1)))
    bea = as_user("bea")
    bea.execute("select teacher_talk_share from public.session_notes where session_id = %s", (t1,))
    check("someone in the cohort reads the teacher's share", [str(r[0]) for r in bea.fetchall()] == ["0.380"])
    check("a student cannot save a share", not attempt(bea, note, (t2, tc, 0.1)))
    check("a student cannot change the share",
          attempt(bea, "update public.session_notes set teacher_talk_share = 0 where session_id = %s returning session_id", (t1,)) and last_rows == [])
    check("a student cannot delete the share",
          attempt(bea, "delete from public.session_notes where session_id = %s returning session_id", (t1,)) and last_rows == [])
    dee = as_user("dee")
    dee.execute("select count(*) from public.session_notes where cohort_id = %s", (tc,))
    check("someone outside the cohort cannot read the share", dee.fetchone()[0] == 0)
    check("a teacher of another cohort cannot save one here", not attempt(dee, note, (t2, tc, 0.2)))
    ben_agent = as_agent("ben")
    check("a teacher's agent cannot save a share", not attempt(ben_agent, note, (t2, tc, 0.2)))
    check("a teacher's agent cannot change a share",
          not attempt(ben_agent, "update public.session_notes set teacher_talk_share = 0.9 where session_id = %s returning session_id", (t1,)) or last_rows == [])
    ben = as_user("ben")
    check("a share must belong to a session of the cohort",
          not attempt(ben, note, (r1, tc, 0.3)))
    check("a teacher can take the share back",
          attempt(ben, "delete from public.session_notes where session_id = %s returning session_id", (t1,)) and len(last_rows) == 1)
    attempt(ben, note, (t2, tc, 0.5))
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (tc,))
    su9.execute("select count(*) from public.session_notes where cohort_id = %s", (tc,))
    check("when the cohort is finished, the talk shares are deleted", su9.fetchone()[0] == 0)

    # ---- Alumni and mentors (migration 20261003200000) ------------------
    # Every cursor shares one connection, so each act starts by becoming
    # the person who does it.
    u = as_user

    def one(name, sql, args=()):
        cur = u(name)
        cur.execute(sql, args)
        return cur.fetchone()

    su10 = conn.cursor(); su10.execute("reset role")
    for name in ["gil", "hal"]:
        uid = str(uuid.uuid4())
        su10.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                     (uid, f'{{"user_name": "{name}", "provider_id": "{abs(hash(name)) % 10**8}"}}'))
        people[name] = uid
    attempt(u("ben"), "insert into public.cohorts (slug, title, created_by, status) values ('alum-from', 'Earlier', %s, 'open') returning id", (people["ben"],))
    early = last_rows[0][0]
    attempt(u("ben"), "insert into public.sessions (cohort_id, number, title) values (%s, 1, 'Week 1')", (early,))
    for name in ["gil", "hal"]:
        attempt(u(name), "insert into public.enrollments (cohort_id, user_id, app_name, app_repo, app_url) values (%s, %s, 'Seed Library', %s, 'https://example.org/seeds')",
                (early, people[name], f"{name}/seed-library"))
    attempt(u("ben"), "update public.cohorts set status = 'finished' where id = %s", (early,))
    su10 = conn.cursor(); su10.execute("reset role")
    su10.execute("select count(*) from public.enrollments where cohort_id = %s and status = 'finished'", (early,))
    check("finishing a cohort marks everyone still in it finished", su10.fetchone()[0] == 2)
    check("a finished member still reads their cohort's sessions",
          one("gil", "select count(*) from public.sessions where cohort_id = %s", (early,))[0] == 1)
    check("a finished member still sees who was in the cohort",
          one("gil", "select count(*) from public.enrollments where cohort_id = %s", (early,))[0] == 2)
    check("a finished member cannot mark themselves enrolled again",
          not attempt(u("gil"), "update public.enrollments set status = 'enrolled' where cohort_id = %s and user_id = %s", (early, people["gil"])))
    attempt(u("ben"), "update public.cohorts set status = 'running' where id = %s", (early,))
    su10 = conn.cursor(); su10.execute("reset role")
    su10.execute("select count(*) from public.enrollments where cohort_id = %s and status = 'enrolled'", (early,))
    check("reopening a finished cohort puts its members back in it", su10.fetchone()[0] == 2)
    attempt(u("ben"), "update public.cohorts set status = 'finished' where id = %s", (early,))
    attempt(u("ben"), issue.replace("'Garden Swap', 'https://example.org/app'", "'Seed Library', 'https://example.org/seeds'"),
            (people["gil"], early, people["ben"], ["web"], "{}", "gil/seed-library"))
    gil_cred = last_rows[0][0] if last_rows else None
    check("the teacher records the finished student's credential", gil_cred is not None)

    attempt(u("ben"), "insert into public.cohorts (slug, title, created_by, status) values ('alum-to', 'Later', %s, 'open') returning id", (people["ben"],))
    later = last_rows[0][0]
    attempt(u("ben"), "insert into public.cohorts (slug, title, created_by) values ('alum-draft', 'Draft', %s) returning id", (people["ben"],))
    draft = last_rows[0][0]
    attempt(u("bea"), "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (later, people["bea"]))
    check("a student cannot make themselves a mentor",
          not attempt(u("bea"), "update public.enrollments set role = 'mentor' where cohort_id = %s and user_id = %s", (later, people["bea"])))
    check("no one joins as a mentor directly (only as a student)",
          not attempt(u("gil"), "insert into public.enrollments (cohort_id, user_id, role) values (%s, %s, 'mentor')", (later, people["gil"])))
    check("someone without a credential is not offered mentoring", one("hal", "select public.can_mentor()")[0] is False)
    check("someone without a credential cannot join as a mentor",
          not attempt(u("hal"), "select public.join_as_mentor(%s)", (later,)))
    check("a credential holder is offered mentoring", one("gil", "select public.can_mentor()")[0] is True)
    check("a credential holder cannot mentor a draft cohort", not attempt(u("gil"), "select public.join_as_mentor(%s)", (draft,)))
    check("a credential holder cannot mentor a finished cohort", not attempt(u("gil"), "select public.join_as_mentor(%s)", (early,)))
    check("a credential holder's agent cannot join as a mentor",
          not attempt(as_agent("gil"), "select public.join_as_mentor(%s)", (later,)))
    check("a credential holder joins an open cohort as a mentor",
          attempt(u("gil"), "select public.join_as_mentor(%s)", (later,)))
    check("they are in it as a mentor",
          one("gil", "select role::text, status::text from public.enrollments where cohort_id = %s and user_id = %s", (later, people["gil"])) == ("mentor", "enrolled"))
    check("a mentor cannot join the same cohort twice", not attempt(u("gil"), "select public.join_as_mentor(%s)", (later,)))
    check("a mentor can edit their own app details",
          attempt(u("gil"), "update public.enrollments set app_name = 'Seed Library, again' where cohort_id = %s and user_id = %s returning app_name", (later, people["gil"])) and len(last_rows) == 1)
    check("a mentor cannot make themselves a student",
          not attempt(u("gil"), "update public.enrollments set role = 'student' where cohort_id = %s and user_id = %s", (later, people["gil"])))
    check("a teacher cannot be a mentor in their own cohort", not attempt(u("ben"), "select public.join_as_mentor(%s)", (later,)))

    attempt(u("ben"), "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'For bea alone.')", (later, people["bea"], people["ben"]))
    attempt(u("bea"), "insert into public.calendar_contacts (cohort_id, user_id, email) values (%s, %s, 'bea@example.org')", (later, people["bea"]))
    check("a mentor cannot read a teacher's notes to students",
          one("gil", "select count(*) from public.teacher_notes where cohort_id = %s", (later,))[0] == 0)
    check("a mentor cannot read students' calendar emails",
          one("gil", "select count(*) from public.calendar_contacts where cohort_id = %s and user_id <> %s", (later, people["gil"]))[0] == 0)
    check("a mentor sees who is in the cohort, like any member",
          one("gil", "select count(*) from public.enrollments where cohort_id = %s", (later,))[0] == 2)

    check("a teacher can make a student a mentor",
          attempt(u("ben"), "update public.enrollments set role = 'mentor' where cohort_id = %s and user_id = %s returning role::text", (later, people["bea"])) and last_rows == [("mentor",)])
    check("and a mentor a student again",
          attempt(u("ben"), "update public.enrollments set role = 'student' where cohort_id = %s and user_id = %s returning role::text", (later, people["bea"])) and last_rows == [("student",)])
    check("a teacher of another cohort cannot change a role here",
          attempt(u("dee"), "update public.enrollments set role = 'mentor' where cohort_id = %s and user_id = %s returning role", (later, people["bea"])) and last_rows == [])

    attempt(u("gil"), "select public.leave_cohort(%s)", (later,))
    check("a mentor can leave",
          one("gil", "select status::text from public.enrollments where cohort_id = %s and user_id = %s", (later, people["gil"])) == ("left",))
    check("someone who left cannot put themselves back",
          not attempt(u("gil"), "update public.enrollments set status = 'enrolled' where cohort_id = %s and user_id = %s", (later, people["gil"])))
    check("someone who left can come back as a mentor", attempt(u("gil"), "select public.join_as_mentor(%s)", (later,)))
    check("and is a mentor again",
          one("gil", "select role::text, status::text from public.enrollments where cohort_id = %s and user_id = %s", (later, people["gil"])) == ("mentor", "enrolled"))

    attempt(u("ben"), "insert into public.cohorts (slug, title, created_by, status) values ('alum-run', 'Running', %s, 'open') returning id", (people["ben"],))
    running = last_rows[0][0]
    attempt(u("ben"), "update public.cohorts set status = 'running' where id = %s", (running,))
    check("a credential holder can mentor a running cohort", attempt(u("gil"), "select public.join_as_mentor(%s)", (running,)))
    attempt(u("ben"), "update public.credentials set revoked_at = now(), revoked_reason = 'Test.' where id = %s", (gil_cred,))
    attempt(u("ben"), "insert into public.cohorts (slug, title, created_by, status) values ('alum-after', 'After', %s, 'open') returning id", (people["ben"],))
    after = last_rows[0][0]
    check("a revoked credential no longer opens mentoring", not attempt(u("gil"), "select public.join_as_mentor(%s)", (after,)))

    # Marks on the path (G3): a person's own, read and written by them alone.
    # Cal deleted their account above, so they come back as a new person.
    su9 = conn.cursor(); su9.execute("reset role")
    people["cal"] = str(uuid.uuid4())
    su9.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                (people["cal"], '{"user_name": "cal", "provider_id": "4242", "avatar_url": "https://example.org/cal.png"}'))
    mark ="insert into public.stage_marks (user_id, stage, item, state, note) values (%s, %s, %s, %s, %s) returning stage, item, state"
    cal = as_user("cal")
    check("someone marks a step of a stage done",
          attempt(cal, mark, (people["cal"], "01", "step-2", "done", None)) and last_rows == [("01", "step-2", "done")])
    check("they mark themselves ready, or not yet",
          attempt(cal, mark, (people["cal"], "01", "ready", "not-yet", None)))
    check("they change their mind",
          attempt(cal, "update public.stage_marks set state = 'ready' where user_id = %s and stage = '01' and item = 'ready' returning state", (people["cal"],))
          and last_rows == [("ready",)])
    check("they keep a note privately",
          attempt(cal, mark, (people["cal"], "setup", "note", "kept", "The address opened on my phone.")))
    check("a mark is one of the path's stages", not attempt(cal, mark, (people["cal"], "09", "ready", "ready", None)))
    check("a step is not marked ready", not attempt(cal, mark, (people["cal"], "02", "step-1", "ready", None)))
    check("a note has words", not attempt(cal, mark, (people["cal"], "02", "note", "kept", "  ")))
    check("only a note carries words", not attempt(cal, mark, (people["cal"], "02", "ready", "ready", "hidden words")))
    check("a stage has one mark of each kind", not attempt(cal, mark, (people["cal"], "01", "step-2", "done", None)))
    check("nobody marks for someone else", not attempt(cal, mark, (people["bea"], "01", "ready", "ready", None)))
    cal.execute("select count(*) from public.stage_marks")
    check("a person reads their own marks", cal.fetchone()[0] == 3)
    ben = as_user("ben")
    ben.execute("select count(*) from public.stage_marks where user_id = %s", (people["cal"],))
    check("a teacher cannot read a person's marks", ben.fetchone()[0] == 0)
    bea = as_user("bea")
    bea.execute("select count(*) from public.stage_marks where user_id = %s", (people["cal"],))
    check("another student cannot read them", bea.fetchone()[0] == 0)
    check("another student cannot change them",
          attempt(bea, "update public.stage_marks set state = 'not-yet' where user_id = %s and item = 'ready' returning state", (people["cal"],)) and last_rows == [])
    check("another student cannot remove them",
          attempt(bea, "delete from public.stage_marks where user_id = %s returning item", (people["cal"],)) and last_rows == [])
    anon = as_user(None)
    check("no one signed out reads them", not attempt(anon, "select count(*) from public.stage_marks") or last_rows == [(0,)])
    cal_agent = as_agent("cal")
    cal_agent.execute("select count(*) from public.stage_marks")
    check("a person's own agent reads their marks", cal_agent.fetchone()[0] == 3)
    check("their agent cannot mark a step", not attempt(cal_agent, mark, (people["cal"], "03", "step-1", "done", None)))
    check("their agent cannot change a mark",
          not attempt(cal_agent, "update public.stage_marks set state = 'not-yet' where user_id = %s and item = 'ready' returning state", (people["cal"],)) or last_rows == [])
    check("their agent cannot remove a mark",
          not attempt(cal_agent, "delete from public.stage_marks where user_id = %s returning item", (people["cal"],)) or last_rows == [])
    cal = as_user("cal")
    check("a person removes their own mark",
          attempt(cal, "delete from public.stage_marks where user_id = %s and stage = '01' and item = 'step-2' returning item", (people["cal"],)) and len(last_rows) == 1)
    cal.execute("select public.delete_my_account()")
    su9.execute("select count(*) from public.stage_marks where user_id = %s", (people["cal"],))
    check("deleting the account deletes the marks", su9.fetchone()[0] == 0)

    # ---- Reaching someone off the site (migration 20261003220000) -------
    su11 = conn.cursor(); su11.execute("reset role")
    for name in ["ivy", "jon"]:
        uid = str(uuid.uuid4())
        su11.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                     (uid, f'{{"user_name": "{name}", "provider_id": "{abs(hash(name)) % 10**8}"}}'))
        people[name] = uid
    attempt(u("ben"), "insert into public.cohorts (slug, title, created_by, status) values ('reach', 'Reach', %s, 'open') returning id", (people["ben"],))
    rc = last_rows[0][0]
    for name in ["ivy", "jon"]:
        attempt(u(name), "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (rc, people[name]))

    def count_as(cur, sql, args=()):
        cur.execute(sql, args)
        return cur.fetchone()[0]

    check("nothing is on until a person chooses it",
          one("ivy", "select count(*) from public.reach_choices")[0] == 0)
    check("a person cannot allow email without giving an address",
          not attempt(u("ivy"), "insert into public.reach_choices (user_id, teachers_may_email) values (%s, true)", (people["ivy"],)))
    check("a person can let their teachers email them",
          attempt(u("ivy"), "insert into public.reach_choices (user_id, email, teachers_may_email) values (%s, 'ivy@example.org', true)", (people["ivy"],)))
    check("no one can choose for someone else",
          not attempt(u("jon"), "insert into public.reach_choices (user_id, email, teachers_may_email) values (%s, 'x@example.org', true)", (people["ivy"],)))
    check("a classmate cannot read someone's address",
          one("jon", "select count(*) from public.reach_choices where user_id = %s", (people["ivy"],))[0] == 0)
    check("a teacher cannot read the table directly either",
          one("ben", "select count(*) from public.reach_choices")[0] == 0)
    check("a person's own agent cannot read their address",
          count_as(as_agent("ivy"), "select count(*) from public.reach_choices") == 0)
    check("an agent cannot change the choice",
          attempt(as_agent("ivy"), "update public.reach_choices set teachers_may_email = false returning user_id") and last_rows == [])

    ok = attempt(u("ben"), "select user_id, may_email, email from public.reach_for(%s)", (rc,))
    got = {r[0]: (r[1], r[2]) for r in last_rows} if ok else {}
    check("a teacher sees the address of someone who chose it",
          got.get(people["ivy"]) == (True, "ivy@example.org"))
    check("and no address for someone who did not choose it",
          got.get(people["jon"]) == (False, None))
    check("a student cannot ask how to reach classmates",
          not attempt(u("jon"), "select * from public.reach_for(%s)", (rc,)))
    check("a teacher of another cohort cannot ask",
          not attempt(u("dee"), "select * from public.reach_for(%s)", (rc,)))
    check("a teacher's agent cannot ask",
          not attempt(as_agent("ben"), "select * from public.reach_for(%s)", (rc,)))

    attempt(u("ivy"), "update public.reach_choices set teachers_may_email = false where user_id = %s", (people["ivy"],))
    attempt(u("ben"), "select user_id, may_email, email from public.reach_for(%s)", (rc,))
    check("turning it off hides the address from teachers at once",
          {r[0]: r[2] for r in last_rows}.get(people["ivy"], "missing") is None)

    attempt(u("jon"), "select public.leave_cohort(%s)", (rc,))
    attempt(u("ben"), "select user_id from public.reach_for(%s)", (rc,))
    check("someone who left is not listed", people["jon"] not in [r[0] for r in last_rows])

    check("a person can ask for notices",
          attempt(u("ivy"), "update public.reach_choices set notices = true where user_id = %s returning notified_at is not null", (people["ivy"],)) and last_rows == [(True,)])
    check("a person cannot move their own notice clock",
          attempt(u("ivy"), "update public.reach_choices set notified_at = now() - interval '9 days' where user_id = %s returning notified_at > now() - interval '1 minute'", (people["ivy"],)) and last_rows == [(True,)])
    check("no one signed in can read the digest",
          not attempt(u("ben"), "select * from public.notice_digest()"))
    check("no one signed in can mark notices sent",
          not attempt(u("ivy"), "select public.mark_notified(array[%s]::uuid[])", (people["ivy"],)))

    def as_server():
        """The service role, as the notices function calls it: no one signed in."""
        cur = conn.cursor()
        cur.execute("reset role")
        cur.execute("select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)")
        cur.execute("set role service_role")
        return cur

    attempt(u("ben"), "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'We missed you. Here is the recording.')", (rc, people["ivy"], people["ben"]))
    sv = as_server(); sv.execute("reset role")
    sv.execute("update public.reach_choices set notified_at = now() - interval '2 days' where user_id = %s", (people["ivy"],))
    sv = as_server()
    sv.execute("select user_id, email, notes, answers from public.notice_digest()")
    rows = [(str(r[0]), r[1], r[2], r[3]) for r in sv.fetchall()]
    check("the server's digest names who has something waiting, with counts and no words",
          rows == [(people["ivy"], "ivy@example.org", 1, 0)])
    sv.execute("select public.mark_notified(array[%s]::uuid[])", (people["ivy"],))
    sv.execute("select count(*) from public.notice_digest()")
    check("once sent, the same note is not sent again", sv.fetchone()[0] == 0)
    sv.execute("reset role")

    attempt(u("ivy"), "select public.delete_my_account()")
    sv = conn.cursor(); sv.execute("reset role")
    sv.execute("select count(*) from public.reach_choices where user_id = %s", (people["ivy"],))
    check("deleting the account deletes the choice", sv.fetchone()[0] == 0)

    # ---- A builder's own app, outside any cohort (migration 20261004010000)
    su12 = conn.cursor(); su12.execute("reset role")
    for name in ["kim", "lou"]:
        uid = str(uuid.uuid4())
        su12.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                     (uid, f'{{"user_name": "{name}", "provider_id": "{abs(hash(name)) % 10**8}"}}'))
        people[name] = uid

    def builder_rows():
        cur = as_user(None)
        cur.execute("select app_repo, kind from public.public_apps() where kind = 'builder'")
        return cur.fetchall()

    check("a builder outside any cohort can add their own app, kept private at first",
          attempt(u("kim"), "insert into public.builder_apps (user_id, app_repo, app_name, app_url) values (%s, 'kim/tide-log', 'Tide Log', 'https://kim.github.io/tide-log/')", (people["kim"],))
          and builder_rows() == [])
    check("no one can add an app in someone else's name",
          not attempt(u("lou"), "insert into public.builder_apps (user_id, app_repo) values (%s, 'lou/not-kims')", (people["kim"],)))
    check("a builder's own AI agent cannot add or change their app",
          not attempt(as_agent("lou"), "insert into public.builder_apps (user_id, app_repo) values (%s, 'lou/by-agent')", (people["lou"],))
          and (lambda ok: not ok or last_rows == [])(attempt(as_agent("kim"), "update public.builder_apps set public = true where user_id = %s returning user_id", (people["kim"],))))
    check("a repository must be written as owner/name",
          not attempt(u("lou"), "insert into public.builder_apps (user_id, app_repo) values (%s, 'not a repo')", (people["lou"],)))
    check("an app's address must be https",
          not attempt(u("lou"), "insert into public.builder_apps (user_id, app_repo, app_url) values (%s, 'lou/x', 'javascript:alert(1)')", (people["lou"],)))
    check("a builder can choose to show their app in public",
          attempt(u("kim"), "update public.builder_apps set public = true where user_id = %s", (people["kim"],))
          and builder_rows() == [("kim/tide-log", "builder")])
    check("a shown builder's app comes after cohort apps, and says it is a builder's own",
          (lambda c: (c.execute("select kind from public.public_apps()"), [r[0] for r in c.fetchall()])[1])(as_user(None))[-1] == "builder")
    check("another person cannot read a builder's row, only the public list",
          one("lou", "select count(*) from public.builder_apps where user_id = %s", (people["kim"],))[0] == 0)
    anon = as_user(None)
    check("the public cannot read the table of builders' apps, which names who they are",
          not attempt(anon, "select user_id from public.builder_apps") or last_rows == [])
    lou = u("lou")
    lou.execute("update public.builder_apps set public = false where user_id = %s", (people["kim"],))
    check("another person cannot hide a builder's app by changing it", lou.rowcount == 0)
    check("an app stays with the person who added it",
          not attempt(u("kim"), "update public.builder_apps set user_id = %s where user_id = %s", (people["lou"], people["kim"])))
    attempt(u("lou"), "insert into public.builder_apps (user_id, app_repo) values (%s, 'lou/quiet-one')", (people["lou"],))
    check("an approver can read shown builders' apps, so they can hide one, and not private ones",
          one("ben", "select count(*) from public.builder_apps where user_id = %s", (people["kim"],))[0] == 1
          and one("ben", "select count(*) from public.builder_apps where user_id = %s", (people["lou"],))[0] == 0)
    check("a teacher who does not approve teachers cannot hide a builder's app",
          not attempt(u("bea"), "insert into public.builder_app_hides (user_id, reason, hidden_by) values (%s, 'no', %s)", (people["kim"], people["bea"])))
    check("an approver can hide a builder's app, in their own name, with a reason",
          attempt(u("ben"), "insert into public.builder_app_hides (user_id, reason, hidden_by) values (%s, 'It asks for a password before it says what it is.', %s)", (people["kim"], people["ben"]))
          and builder_rows() == [])
    check("an approver cannot hide in someone else's name",
          not attempt(u("ben"), "update public.builder_app_hides set hidden_by = %s where user_id = %s", (people["bea"], people["kim"])))
    check("the builder sees that their app is hidden, and why",
          one("kim", "select reason from public.builder_app_hides where user_id = %s", (people["kim"],))[0].startswith("It asks for a password"))
    check("the hide never moves the builder's own switch",
          one("kim", "select public from public.builder_apps where user_id = %s", (people["kim"],))[0] is True)
    check("the builder cannot take the hide down themselves",
          not attempt(u("kim"), "delete from public.builder_app_hides where user_id = %s returning user_id", (people["kim"],)) or last_rows == [])
    check("another person cannot read why an app was hidden",
          one("lou", "select count(*) from public.builder_app_hides")[0] == 0)
    check("an approver can show it again",
          attempt(u("ben"), "delete from public.builder_app_hides where user_id = %s returning user_id", (people["kim"],)) and len(last_rows) == 1
          and builder_rows() == [("kim/tide-log", "builder")])
    check("a builder can take their app off the hub",
          attempt(u("lou"), "delete from public.builder_apps where user_id = %s returning user_id", (people["lou"],)) and len(last_rows) == 1)
    attempt(u("kim"), "select public.delete_my_account()")
    check("deleting the account deletes the builder's app, and it leaves the public list", builder_rows() == [])

    # ---- A teacher asks meet@ to set up the calls (migration 20261004000000)
    attempt(u("ben"), "insert into public.cohorts (slug, title, created_by, status, time_zone) values ('queue', 'Queue', %s, 'open', 'America/Denver') returning id", (people["ben"],))
    qc = last_rows[0][0]
    attempt(u("jon"), "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (qc, people["jon"]))
    attempt(u("jon"), "insert into public.calendar_contacts (cohort_id, user_id, email) values (%s, %s, 'jon@example.org')", (qc, people["jon"]))
    attempt(u("ben"), "insert into public.calendar_contacts (cohort_id, user_id, email) values (%s, %s, 'ben@example.org')", (qc, people["ben"]))
    attempt(u("ben"), "insert into public.sessions (cohort_id, number) values (%s, 1), (%s, 2)", (qc, qc))
    attempt(u("ben"), "insert into public.groups (cohort_id, name) values (%s, 'Trio Q') returning id", (qc,))
    qg = last_rows[0][0]
    attempt(u("ben"), "insert into public.group_members (group_id, user_id) values (%s, %s)", (qg, people["jon"]))

    check("a student cannot ask meet@ to set up the calls",
          not attempt(u("jon"), "insert into public.setup_requests (cohort_id) values (%s)", (qc,)))
    check("a teacher of another cohort cannot ask for this one",
          not attempt(u("dee"), "insert into public.setup_requests (cohort_id) values (%s)", (qc,)))
    check("a teacher's agent cannot ask",
          not attempt(as_agent("ben"), "insert into public.setup_requests (cohort_id) values (%s)", (qc,)))
    check("a request cannot carry an email address",
          not attempt(u("ben"), "insert into public.setup_requests (cohort_id, payload) values (%s, '{\"note\": \"x@example.org\"}')", (qc,)))
    check("the cohort's teacher can ask, and it starts waiting whatever they send",
          attempt(u("ben"), "insert into public.setup_requests (cohort_id, state, detail) values (%s, 'done', 'made up') returning state, detail, requested_by", (qc,))
          and last_rows == [("waiting", None, people["ben"])])
    check("asking twice does not queue two",
          not attempt(u("ben"), "insert into public.setup_requests (cohort_id) values (%s)", (qc,)))
    check("a student cannot see the request",
          one("jon", "select count(*) from public.setup_requests where cohort_id = %s", (qc,))[0] == 0)
    check("the teacher cannot mark their own request done",
          attempt(u("ben"), "update public.setup_requests set state = 'done' where cohort_id = %s returning id", (qc,)) and last_rows == [])
    check("no one signed in can claim requests",
          not attempt(u("ben"), "select * from public.claim_setup_requests(5)"))

    sv = as_server()
    sv.execute("select id, cohort ->> 'slug', members, teachers, groups from public.claim_setup_requests(5)")
    got = sv.fetchall()
    check("meet@'s script claims it with the invitation emails read at that moment",
          len(got) == 1 and got[0][1] == "queue" and list(got[0][2]) == ["jon@example.org"] and list(got[0][3]) == ["ben@example.org"]
          and got[0][4][0]["emails"] == ["jon@example.org"])
    rid = got[0][0]
    sv.execute("select count(*) from public.claim_setup_requests(5)")
    check("a claimed request is not handed out twice", sv.fetchone()[0] == 0)
    key = "g-" + str(qg).replace("-", "")[:8]
    sv.execute("select public.finish_setup_request(%s, true, 'Made.', 'https://meet.google.com/abc-defg-hij', %s::jsonb)",
               (rid, '{"%s": {"url": "https://meet.google.com/qqq-rrrr-sss", "space": "spaces/AbC_12"}}' % key))
    sv.execute("reset role")
    sv.execute("select count(*) from public.sessions where cohort_id = %s and meet_url = 'https://meet.google.com/abc-defg-hij'", (qc,))
    check("the weekly Meet link goes on every session", sv.fetchone()[0] == 2)
    sv.execute("select meet_url, meet_space from public.groups where id = %s", (qg,))
    check("and the group's room goes on its group", sv.fetchone() == ("https://meet.google.com/qqq-rrrr-sss", "spaces/AbC_12"))
    check("the teacher sees it done",
          one("ben", "select state from public.setup_requests where id = %s", (rid,))[0] == "done")
    sv = as_server()
    sv.execute("select public.finish_setup_request(%s, true, 'again', 'https://meet.google.com/zzz-zzzz-zzz', null)", (rid,))
    check("a finished request cannot be finished again", sv.fetchone()[0] == "not working")
    sv.execute("reset role")
    check("the teacher can clear a finished request and ask again",
          attempt(u("ben"), "delete from public.setup_requests where id = %s returning id", (rid,)) and len(last_rows) == 1
          and attempt(u("ben"), "insert into public.setup_requests (cohort_id) values (%s)", (qc,)))

    # ---- Co-teachers (migration 20261004020000) -------------------------
    if "kofi" not in people:
        uid = str(uuid.uuid4())
        su.execute("reset role")
        su.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                   (uid, '{"user_name": "kofi", "provider_id": "%d"}' % (abs(hash("kofi")) % 10**8)))
        people["kofi"] = uid
    su.execute("reset role")
    su.execute("insert into public.teachers (user_id) values (%s) on conflict do nothing", (people["kofi"],))
    attempt(as_user("ben"), "insert into public.cohorts (slug, title, created_by) values ('co-teach', 'Co-teach', %s) returning id", (people["ben"],))
    ct = last_rows[0][0]
    check("a teacher can add another teacher to their cohort",
          attempt(as_user("ben"), "insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (ct, people["kofi"])))
    check("a student cannot remove a cohort's teacher",
          attempt(as_user("bea"), "delete from public.cohort_teachers where cohort_id = %s and user_id = %s returning user_id", (ct, people["kofi"])) and last_rows == [])
    check("a teacher's agent cannot remove a co-teacher",
          attempt(as_agent("ben"), "delete from public.cohort_teachers where cohort_id = %s and user_id = %s returning user_id", (ct, people["kofi"])) and last_rows == [])
    check("a teacher of the cohort can remove a co-teacher",
          attempt(as_user("ben"), "delete from public.cohort_teachers where cohort_id = %s and user_id = %s returning user_id", (ct, people["kofi"])) and len(last_rows) == 1)
    check("the cohort's maker cannot be taken off it, even by themselves",
          not attempt(as_user("ben"), "delete from public.cohort_teachers where cohort_id = %s and user_id = %s returning user_id", (ct, people["ben"])))
    attempt(as_user("ben"), "insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (ct, people["kofi"]))
    check("nor by a co-teacher",
          not attempt(as_user("kofi"), "delete from public.cohort_teachers where cohort_id = %s and user_id = %s returning user_id", (ct, people["ben"])))
    check("a co-teacher can step away from the cohort",
          attempt(as_user("kofi"), "delete from public.cohort_teachers where cohort_id = %s and user_id = %s returning user_id", (ct, people["kofi"])) and len(last_rows) == 1)
    check("and then no longer teaches it",
          attempt(as_user("kofi"), "update public.cohorts set title = 'Taken' where id = %s returning id", (ct,)) and last_rows == [])
    check("deleting the cohort still takes its teachers' rows with it",
          attempt(as_user("ben"), "delete from public.cohorts where id = %s returning id", (ct,)) and len(last_rows) == 1)
    su.execute("reset role")
    su.execute("select count(*) from public.cohort_teachers where cohort_id = %s", (ct,))
    check("and leaves none behind", su.fetchone()[0] == 0)

    # ---- The week-5 showing, open to guests (migration 20261004030000) ---
    su.execute("reset role")
    su.execute("insert into public.cohorts (slug, title, created_by, status) values ('show-off', 'Show off', %s, 'running') returning id", (people["ben"],))
    sc = su.fetchone()[0]
    su.execute("insert into public.sessions (cohort_id, number, starts_at, title, meet_url) values (%s, 5, now() + interval '3 days', 'The showing', 'https://meet.google.com/abc-defg-hij') returning id", (sc,))
    s5 = su.fetchone()[0]
    su.execute("insert into public.sessions (cohort_id, number, starts_at, title, meet_url) values (%s, 4, now() - interval '4 days', 'Week four', 'https://meet.google.com/zzz-zzzz-zzz')", (sc,))
    for name in ["ola", "pim"]:
        if name not in people:
            uid = str(uuid.uuid4())
            su.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                       (uid, '{"user_name": "%s", "provider_id": "%d"}' % (name, abs(hash(name)) % 10**8)))
            people[name] = uid
    su.execute("insert into public.enrollments (cohort_id, user_id, app_name, app_repo, app_public) values (%s, %s, 'Shown app', 'ola/shown', true), (%s, %s, 'Quiet app', 'pim/quiet', false)",
               (sc, people["ola"], sc, people["pim"]))

    def showcases(name):
        cur = as_user(name)
        cur.execute("select cohort_slug, session_number, guest_link, apps from public.public_showcases() where cohort_slug = 'show-off'")
        return cur.fetchall()

    check("before a teacher marks it, no session of the cohort is a public showcase", showcases(None) == [])
    check("a student cannot mark a session as a public showcase",
          attempt(as_user("ola"), "update public.sessions set public_showcase = true where id = %s returning id", (s5,)) and last_rows == [])
    check("a teacher's agent cannot mark one either",
          attempt(as_agent("ben"), "update public.sessions set public_showcase = true where id = %s returning id", (s5,)) and last_rows == [])
    check("the cohort's teacher can mark the showing as public",
          attempt(as_user("ben"), "update public.sessions set public_showcase = true where id = %s returning id", (s5,)) and len(last_rows) == 1)
    rows = showcases(None)
    check("a guest who is not signed in sees that one session, and only that one", [(r[0], r[1]) for r in rows] == [("show-off", 5)])
    check("the Meet link stays hidden until the teacher chooses to share it", rows and rows[0][2] is None)
    check("only the apps their students chose to show appear, never a private one",
          rows and [a["app_repo"] for a in rows[0][3]] == ["ola/shown"])
    attempt(as_user("ben"), "update public.sessions set showcase_shares_link = true where id = %s", (s5,))
    rows = showcases(None)
    check("once the teacher shares it, guests see the Meet link", rows and rows[0][2] == "https://meet.google.com/abc-defg-hij")
    su.execute("reset role")
    su.execute("insert into public.app_hides (cohort_id, user_id, hidden_by) values (%s, %s, %s)", (sc, people["ola"], people["ben"]))
    rows = showcases(None)
    check("an app a teacher hid from /apps/ is hidden from the showcase too", rows and rows[0][3] == [])
    su.execute("reset role")
    su.execute("update public.cohorts set status = 'draft' where id = %s", (sc,))
    check("a draft cohort's showcase is never public", showcases(None) == [])
    su.execute("reset role")
    su.execute("update public.cohorts set status = 'running' where id = %s", (sc,))
    check("an agent can read the public showcases, like anyone", (lambda c: (c.execute("select count(*) from public.public_showcases() where cohort_slug = 'show-off'"), c.fetchone()[0])[1])(as_agent("ola")) == 1)
    check("guests still cannot read the session itself",
          attempt(as_user(None), "select id from public.sessions where id = %s", (s5,)) and last_rows == [])

    # A link the showcase publishes lets nobody in as a guest (20261226010000).
    wen = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into auth.users (id, raw_app_meta_data) values (%s, '{}')", (wen,))
    people["wen"] = wen
    w = as_user("wen"); w.execute("select public.join_call('abc-defg-hij')")
    check("a published showcase link makes no guest", w.fetchall() == [(None,)])
    w = as_user("wen"); w.execute("select count(*) from public.sessions where cohort_id = %s", (sc,))
    check("and reads nothing of the cohort", w.fetchall() == [(0,)])
    o = as_user("ola"); o.execute("select public.join_call('abc-defg-hij')")
    check("a member still comes in by it", o.fetchall() == [(sc,)])
    w = as_user("wen"); w.execute("select public.join_call('zzz-zzzz-zzz')")
    check("a link that is not published still makes a guest", w.fetchall() == [(sc,)])
    su.execute("reset role")
    su.execute("delete from public.call_guests where user_id = %s", (wen,))

    # Nobody moves their enrollment into another cohort (20261226010000).
    su.execute("reset role")
    su.execute("insert into public.cohorts (slug, title, created_by, status, listed) values ('closed-door', 'Closed', %s, 'running', false) returning id", (people["ben"],))
    shut = su.fetchone()[0]
    check("a learner cannot move their enrollment into another cohort",
          not attempt(as_user("pim"), "update public.enrollments set cohort_id = %s where user_id = %s and cohort_id = %s returning 1", (shut, people["pim"], sc))
          and "stays with its cohort" in last_reason[0])
    check("nor hand it to someone else",
          not attempt(as_user("ola"), "update public.enrollments set user_id = %s where user_id = %s and cohort_id = %s returning 1", (wen, people["ola"], sc)))
    check("they still edit their own app's name",
          attempt(as_user("ola"), "update public.enrollments set app_name = 'Still mine' where user_id = %s and cohort_id = %s returning 1", (people["ola"], sc)) and len(last_rows) == 1)

    # Only the server or an admin names a cohort's repository and team.
    su.execute("reset role")
    su.execute("insert into public.teachers (user_id) values (%s) on conflict do nothing", (wen,))
    su.execute("insert into public.cohorts (slug, title, created_by, status) values ('wens', 'Wen', %s, 'running') returning id", (wen,))
    wc = su.fetchone()[0]
    su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s) on conflict do nothing", (wc, wen))
    check("another leader cannot point their cohort at a repository",
          not attempt(as_user("wen"), "update public.cohorts set github_repo = 'humanshaped/automation' where id = %s returning 1", (wc,)))
    check("or at a team",
          not attempt(as_user("wen"), "update public.cohorts set github_team = 'owners' where id = %s returning 1", (wc,)))
    check("or make a new cohort already pointing at one",
          not attempt(as_user("wen"), "insert into public.cohorts (slug, title, created_by, github_team) values ('wens-2', 'Wen 2', %s, 'owners') returning id", (wen,)))
    check("they still edit the rest of their cohort",
          attempt(as_user("wen"), "update public.cohorts set title = 'Wen''s' where id = %s returning 1", (wc,)) and len(last_rows) == 1)

    # Leaving ends a guest's way in, as removing does.
    su.execute("reset role")
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (shut, wen))
    su.execute("insert into public.call_guests (cohort_id, user_id, name) values (%s, %s, 'wen'), (%s, %s, 'second account')", (shut, wen, shut, people["pim"]))
    su.execute("update public.call_guests set member_id = %s where cohort_id = %s and user_id = %s", (wen, shut, people["pim"]))
    attempt(as_user("wen"), "select public.leave_cohort(%s)", (shut,))
    su.execute("reset role")
    su.execute("select count(*) from public.call_guests where cohort_id = %s", (shut,))
    check("leaving removes your guest row, and a second account tied to you", su.fetchone()[0] == 0)

    # Signers (migration 20261004040000): a signer reads every credential
    # waiting to be signed and attaches the signed file, across cohorts,
    # and gains no other right.
    su.execute("reset role")
    su.execute("select can_sign from public.teachers where user_id = %s", (people["ben"],))
    check("Ben signs, from his first sign-in", su.fetchone()[0] is True)
    attempt(as_user("kofi"), "insert into public.cohorts (slug, title, created_by, status) values ('kofi-cohort', 'Kofi''s cohort', %s, 'open') returning id", (people["kofi"],))
    kc = last_rows[0][0]
    attempt(as_user("fay"), "insert into public.enrollments (cohort_id, user_id, app_name, app_repo, app_url) values (%s, %s, 'Seed Library', 'fay/seed-library', 'https://example.org/seeds')", (kc, people["fay"]))
    attempt(as_user("kofi"), "update public.cohorts set status = 'finished' where id = %s", (kc,))
    check("a teacher who does not sign records a credential in their own cohort",
          attempt(as_user("kofi"), "insert into public.credentials (user_id, cohort_id, issued_by, platforms, platform_links, evidence_repo, app_name, app_url) "
                  "values (%s, %s, %s, '{web}', '{}', 'fay/seed-library', 'Seed Library', 'https://example.org/seeds') returning id", (people["fay"], kc, people["kofi"])))
    kcred = last_rows[0][0]
    to_sign = "select id, github_login, cohort_title from public.credentials_to_sign()"
    check("a teacher who does not sign sees nothing waiting to be signed",
          attempt(as_user("kofi"), to_sign) and last_rows == [])
    check("a student sees nothing waiting to be signed",
          attempt(as_user("bea"), to_sign) and last_rows == [])
    check("the signer sees it, in a cohort they do not teach, with what the request needs",
          attempt(as_user("ben"), to_sign) and any(r[0] == kcred and r[1] == "fay" and r[2] == "Kofi's cohort" for r in last_rows))
    kgood = ('{"id": "https://humanshaped.org/credential/?id=%s", "issuer": {"id": "did:web:humanshaped.org"}, '
             '"proof": {"cryptosuite": "eddsa-rdfc-2022", "proofValue": "z1"}}') % kcred
    attach = "select public.attach_signed_credential(%s, %s)"
    check("a teacher who does not sign cannot attach a signed file through the signer's door",
          not attempt(as_user("kofi"), attach, (kcred, kgood)))
    check("the signer's agent cannot attach one",
          not attempt(as_agent("ben"), attach, (kcred, kgood)))
    check("the signer cannot attach a file for another record",
          not attempt(as_user("ben"), attach, (kcred, kgood.replace(str(kcred), "00000000-0000-0000-0000-000000000000"))))
    check("the signer can attach the signed file",
          attempt(as_user("ben"), attach, (kcred, kgood)))
    su.execute("reset role")
    su.execute("select signed_at is not null from public.credentials where id = %s", (kcred,))
    check("and the time it was signed is recorded", su.fetchone()[0] is True)
    check("a signed credential is no longer waiting",
          attempt(as_user("ben"), to_sign) and all(r[0] != kcred for r in last_rows))
    check("nor can it be signed again",
          not attempt(as_user("ben"), attach, (kcred, kgood)))
    check("signing gives no right to revoke in a cohort the signer does not teach",
          attempt(as_user("ben"), "update public.credentials set revoked_at = now() where id = %s returning id", (kcred,)) and last_rows == [])
    check("a teacher cannot make themselves a signer",
          attempt(as_user("kofi"), "update public.teachers set can_sign = true where user_id = %s returning user_id", (people["kofi"],)) and last_rows == [])

    # The run of show (migration 20261004050000): a session's scenes,
    # written by the cohort's teachers, read by the cohort; the teacher's
    # notes for a scene read by teachers only; agents read and never
    # write; reordering and copying through two functions. bea is a
    # student here; dee is not in the cohort.
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('show-test', 'Show', %s, 'open') returning id", (people["ben"],))
    sc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1), (%s, 2) returning id", (sc, sc))
    s1, s2 = last_rows[0][0], last_rows[1][0]
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('show-other', 'Other', %s, 'open') returning id", (people["ben"],))
    oc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (oc,))
    o1 = last_rows[0][0]
    bea = as_user("bea")
    attempt(bea, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (sc, people["bea"]))
    ben = as_user("ben")
    scene = "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, body, config) values (%s, %s, %s, %s, %s, %s, %s, %s::jsonb) returning id, created_by"
    check("a teacher adds a scene to a session's run of show, in their own name",
          attempt(ben, scene, (sc, s1, 0, "talk", "Arrive", 7, "One line each in the chat.", "{}")) and last_rows[0][1] == people["ben"])
    a1 = last_rows[0][0]
    attempt(ben, scene, (sc, s1, 1, "rooms", "Show what you brought back", 25, None,
                         '{"prompt": "Show it on the real device.", "room_scenes": [{"title": "Their question", "minutes": 2}]}'))
    a2 = last_rows[0][0]
    attempt(ben, scene, (sc, s1, 2, "question", "Check", 3, None, '{"prompt": "Which one?", "options": ["This", "That"]}'))
    a3 = last_rows[0][0]
    check("a scene's kind must be one the run of show knows",
          not attempt(ben, scene, (sc, s1, 3, "lecture", "Talk", 5, None, "{}")))
    check("the design stage is a kind of scene, with a template",
          attempt(ben, scene, (oc, o1, 0, "design", "Sketch the screen", 10, None, '{"template": "Phone screen"}')))
    check("the old name, board, is not a kind of scene",
          not attempt(ben, scene, (sc, s1, 3, "board", "Board", 5, None, "{}")))
    check("a talk scene carries no configuration",
          not attempt(ben, scene, (sc, s1, 3, "talk", "Talk", 5, None, '{"options": ["a", "b"]}')))
    check("a question's options are two to eight short words",
          not attempt(ben, scene, (sc, s1, 3, "question", "Q", 2, None, '{"options": ["only one"]}')))
    check("a room's own scenes each need a title and minutes",
          not attempt(ben, scene, (sc, s1, 3, "rooms", "R", 20, None, '{"room_scenes": [{"title": "No minutes"}]}')))
    check("two scenes cannot share a place in the run of show",
          not attempt(ben, scene, (sc, s1, 0, "break", "Break", 3, None, "{}")))
    check("a scene belongs to a session of its own cohort",
          not attempt(ben, scene, (sc, o1, 0, "talk", "Elsewhere", 5, None, "{}")))
    check("a teacher can edit a scene's words and minutes",
          attempt(ben, "update public.scenes set title = 'Arrive, and say hello', minutes = 6 where id = %s returning minutes", (a1,)) and last_rows == [(6,)])
    check("a scene cannot move to another session",
          not attempt(ben, "update public.scenes set session_id = %s where id = %s", (s2, a1)))
    note = "insert into public.scene_notes (scene_id, cohort_id, body) values (%s, %s, %s) returning updated_by"
    check("a teacher keeps a private note for a scene",
          attempt(ben, note, (a1, sc, "Remember to name last week's muddy point.")) and last_rows[0][0] == people["ben"])
    check("a note is only for a scene of the same cohort",
          not attempt(ben, note, (a2, oc, "Wrong cohort.")))
    bea = as_user("bea")
    bea.execute("select title from public.scenes where session_id = %s order by position", (s1,))
    check("someone in the cohort reads the run of show", [r[0] for r in bea.fetchall()] == ["Arrive, and say hello", "Show what you brought back", "Check"])
    bea.execute("select count(*) from public.scene_notes where cohort_id = %s", (sc,))
    check("a student cannot read the teacher's notes for a scene", bea.fetchone()[0] == 0)
    check("a student cannot add a scene", not attempt(bea, scene, (sc, s1, 5, "talk", "Mine", 5, None, "{}")))
    check("a student cannot change a scene",
          attempt(bea, "update public.scenes set title = 'Mine' where id = %s returning id", (a1,)) and last_rows == [])
    check("a student cannot remove a scene",
          attempt(bea, "delete from public.scenes where id = %s returning id", (a1,)) and last_rows == [])
    check("a student cannot reorder the run of show",
          not attempt(bea, "select public.reorder_scenes(%s, %s::uuid[])", (s1, "{%s,%s,%s}" % (a3, a2, a1))))
    dee = as_user("dee")
    dee.execute("select count(*) from public.scenes where cohort_id = %s", (sc,))
    check("someone outside the cohort cannot read its run of show", dee.fetchone()[0] == 0)
    check("someone outside the cohort cannot add a scene", not attempt(dee, scene, (sc, s1, 6, "talk", "Hi", 5, None, "{}")))
    ben_agent = as_agent("ben")
    ben_agent.execute("select count(*) from public.scenes where session_id = %s", (s1,))
    check("a teacher's agent reads the run of show", ben_agent.fetchone()[0] == 3)
    check("a teacher's agent cannot add a scene", not attempt(ben_agent, scene, (sc, s1, 7, "talk", "Agent", 5, None, "{}")))
    check("a teacher's agent cannot change a scene",
          attempt(ben_agent, "update public.scenes set title = 'Agent' where id = %s returning id", (a1,)) and last_rows == [])
    check("a teacher's agent cannot reorder the run of show",
          not attempt(ben_agent, "select public.reorder_scenes(%s, %s::uuid[])", (s1, "{%s,%s,%s}" % (a3, a2, a1))))
    check("a teacher's agent cannot write a scene note", not attempt(ben_agent, note, (a2, sc, "Agent note.")))
    ben = as_user("ben")
    check("a teacher reorders the whole run of show at once",
          attempt(ben, "select public.reorder_scenes(%s, %s::uuid[])", (s1, "{%s,%s,%s}" % (a3, a1, a2))))
    ben.execute("select id from public.scenes where session_id = %s order by position", (s1,))
    check("and the scenes are in the new order", [r[0] for r in ben.fetchall()] == [a3, a1, a2])
    check("reordering refuses a list that leaves a scene out",
          not attempt(ben, "select public.reorder_scenes(%s, %s::uuid[])", (s1, "{%s,%s}" % (a1, a2))))
    ben.execute("select public.save_scene_deck(id, %s) from public.scenes where session_id = %s and kind = 'talk'", ("# Hello\n> say hi", s1))
    ben.execute("update public.scenes set goal = 'Why it matters', config = config || jsonb_build_object('results_of', (select id from public.scenes where session_id = %s and kind = 'question')::text) where session_id = %s and kind = 'talk'", (s1, s1))
    ben.execute("insert into public.workbooks (cohort_id, session_id, kind, title, blocks) values (%s, %s, 'group', 'Room work', '[{\"key\":\"b1\",\"type\":\"free\",\"text\":\"Why?\"}]') returning id", (sc, s1))
    old_wb = ben.fetchone()[0]
    ben.execute("update public.scenes set config = config || jsonb_build_object('workbooks', jsonb_build_array(%s::text)) where session_id = %s and kind = 'rooms'", (str(old_wb), s1))
    check("a teacher copies last week's run of show into an empty session",
          attempt(ben, "select public.copy_scenes(%s, %s)", (s1, s2)) and last_rows == [(3,)])
    ben.execute("select s.slides, s.goal, d.body, s.config->>'results_of' = (select id::text from public.scenes where session_id = %s and kind = 'question') from public.scenes s join public.scene_decks d on d.scene_id = s.id where s.session_id = %s and s.kind = 'talk'", (s2, s2))
    check("the copy keeps a part's slides, its speaker notes, and its purpose, and points at the copied question",
          ben.fetchone() == ("# Hello", "Why it matters", "# Hello\n> say hi", True))
    ben.execute("select w.title, w.session_id = %s, w.id <> %s from public.scenes s join public.workbooks w on w.id = (s.config->'workbooks'->>0)::uuid where s.session_id = %s and s.kind = 'rooms'", (s2, old_wb, s2))
    check("and a room's group workbook comes along as the new session's own", ben.fetchone() == ("Room work", True, True))
    ben.execute("select kind from public.scenes where session_id = %s order by position", (s2,))
    check("the copy keeps the order and kinds", [r[0] for r in ben.fetchall()] == ["question", "talk", "rooms"])
    ben.execute("select count(*) from public.scene_notes n join public.scenes s on s.id = n.scene_id where s.session_id = %s", (s2,))
    check("and the teacher's notes come with it", ben.fetchone()[0] == 1)
    check("copying never overwrites a run of show that is already there",
          not attempt(ben, "select public.copy_scenes(%s, %s)", (s1, s2)))
    bea = as_user("bea")
    check("a student cannot copy a run of show",
          not attempt(bea, "select public.copy_scenes(%s, %s)", (s1, o1)))
    ben = as_user("ben")
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (sc,))
    ben.execute("select count(*) from public.scenes where cohort_id = %s", (sc,))
    check("the run of show stays when the cohort finishes, for a later cohort to copy", ben.fetchone()[0] == 6)
    ben.execute("delete from public.sessions where id = %s", (s2,))
    ben.execute("select count(*) from public.scenes where session_id = %s", (s2,))
    check("a session's scenes go with it", ben.fetchone()[0] == 0)

    # ---- Google sign-in beside GitHub (migration 20261004060000) -------
    # The sign-in system writes identities with no signed-in person in the
    # database session; every cursor shares one connection, so clear it.
    def as_system():
        su.execute("reset role")
        su.execute("select set_config('request.jwt.claim.sub', '', false)")
        su.execute("select set_config('request.jwt.claims', '', false)")
    as_system()
    def new_account(name, app_meta, user_meta):
        uid = str(uuid.uuid4())
        su.execute("insert into auth.users (id, raw_app_meta_data, raw_user_meta_data) values (%s, %s, %s)",
                   (uid, json.dumps(app_meta), json.dumps(user_meta)))
        people[name] = uid
        return uid
    def profile(name):
        su.execute("select github_login, github_id, display_name, avatar_url from public.profiles where id = %s", (people[name],))
        return su.fetchone()
    gail = new_account("gail", {"provider": "google", "providers": ["google"]},
                       {"name": "Gail Example", "picture": "https://example.org/gail.png",
                        "provider_id": "107691503500061507151130823", "email": "gail@example.org"})
    g = profile("gail")
    check("a Google-first sign-up gets a profile, with its name and picture", g is not None and g[2] == "Gail Example" and g[3] == "https://example.org/gail.png")
    check("and no GitHub name or number until GitHub is linked", g[0] is None and g[1] is None)
    new_account("eve", {"provider": "email", "providers": ["email"]}, {"user_name": "bhwilkoff", "provider_id": "42"})
    e = profile("eve")
    check("an email sign-up cannot claim a GitHub name by typing it", e is not None and e[0] is None and e[1] is None)
    su.execute("select count(*) from public.teachers where user_id = %s", (people["eve"],))
    check("nor become a teacher by claiming Ben's", su.fetchone()[0] == 0)
    gopen = str(uuid.uuid4())
    su.execute("insert into public.cohorts (id, slug, title, status, created_by, time_zone) values (%s, 'google-open', 'Open for Google', 'open', %s, 'America/Denver')",
               (gopen, people["ben"]))
    join = "insert into public.enrollments (cohort_id, user_id) values (%s, %s) returning user_id"
    su.execute("insert into auth.identities (user_id, provider, provider_id, identity_data) values (%s, 'google', '107691503500061507151130823', %s)",
               (gail, json.dumps({"email": "gail@example.org", "name": "Gail Example"})))
    check("someone with only Google, and no GitHub, joins a cohort (migration 20261216010000)",
          attempt(as_user("gail"), join, (gopen, gail)))
    as_system()
    su.execute("select email from public.calendar_contacts where cohort_id = %s and user_id = %s", (gopen, gail))
    check("and their calendar address is the Google address they joined with", su.fetchall() == [("gail@example.org",)])
    check("their profile still has no GitHub name", profile("gail")[0] is None)
    su.execute("insert into auth.identities (user_id, provider, provider_id, identity_data) values (%s, 'github', '777', %s)",
               (gail, json.dumps({"user_name": "gail-gh", "provider_id": "777", "avatar_url": "https://example.org/gh.png"})))
    g = profile("gail")
    check("linking GitHub fills in the GitHub name and number", g[0] == "gail-gh" and g[1] == 777)
    check("and keeps the picture the account already had", g[3] == "https://example.org/gail.png")
    check("adding GitHub later keeps them in the cohort", attempt(as_user("gail"), "select 1 from public.enrollments where cohort_id = %s and user_id = %s", (gopen, gail)) and len(last_rows) == 1)
    as_system()
    su.execute("insert into auth.identities (user_id, provider, provider_id, identity_data) values (%s, 'google', '1076915035000615', %s)",
               (people["bea"], json.dumps({"name": "Bea G", "email": "bea@example.org"})))
    check("linking Google to a GitHub account leaves its GitHub name alone", profile("bea")[0] == "bea")
    su.execute("delete from auth.identities where user_id = %s and provider = 'github'", (gail,))
    g = profile("gail")
    check("unlinking GitHub takes the GitHub name off the profile", g[0] is None and g[1] is None)
    check("a person cannot write a GitHub name onto their own profile",
          not attempt(as_user("gail"), "update public.profiles set github_login = 'someone-else' where id = %s returning id", (gail,)))
    check("nor change the GitHub name their profile already has",
          not attempt(as_user("bea"), "update public.profiles set github_login = 'someone-else' where id = %s returning id", (people["bea"],)))
    check("but they can still change their display name",
          attempt(as_user("bea"), "update public.profiles set display_name = 'Bea B' where id = %s returning id", (people["bea"],)) and len(last_rows) == 1)
    # A display name stays a name (migration 20261022010000).
    check("a display name with spaces around it is refused",
          not attempt(as_user("bea"), "update public.profiles set display_name = ' Bea ' where id = %s returning id", (people["bea"],)) and "profiles_display_name_shape" in last_reason[0])
    check("so is an empty one, or one past 80 characters",
          not attempt(as_user("bea"), "update public.profiles set display_name = '' where id = %s returning id", (people["bea"],))
          and not attempt(as_user("bea"), "update public.profiles set display_name = repeat('a', 81) where id = %s returning id", (people["bea"],)))
    check("and clearing it falls back to the GitHub name",
          attempt(as_user("bea"), "update public.profiles set display_name = null where id = %s returning id", (people["bea"],)) and len(last_rows) == 1)
    check("nobody can change someone else's display name",
          attempt(as_user("bea"), "update public.profiles set display_name = 'Not Ben' where id = %s returning id", (people["ben"],)) and len(last_rows) == 0)
    as_system()


    # Running the show (migration 20261004070000): one show_state row per
    # session, which scene is happening now and what the main stage
    # shows; the cohort's teachers move it, the cohort follows it, agents
    # only read it, and it goes when the cohort finishes. bea is a
    # student here; dee is not in the cohort.
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('run-test', 'Run', %s, 'open') returning id", (people["ben"],))
    rc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (rc,))
    r1 = last_rows[0][0]
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('run-other', 'Other', %s, 'open') returning id", (people["ben"],))
    roc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (roc,))
    ro1 = last_rows[0][0]
    bea = as_user("bea")
    attempt(bea, "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (rc, people["bea"]))
    attempt(bea, "insert into public.live_queue (cohort_id, session_id, user_id, kind, url, note) values (%s, %s, %s, 'app', 'https://bea.github.io/garden-swap', 'The new list') returning id", (rc, r1, people["bea"]))
    rq = last_rows[0][0]
    ben = as_user("ben")
    attempt(ben, "insert into public.live_checks (cohort_id, session_id, created_by, prompt, choices) values (%s, %s, %s, 'Which one?', array['This', 'That']) returning id", (rc, r1, people["ben"]))
    rk = last_rows[0][0]
    attempt(ben, "insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'Elsewhere?') returning id", (roc, ro1, people["ben"]))
    rk_other = last_rows[0][0]
    start = "insert into public.show_state (session_id, cohort_id, current_scene) values (%s, %s, %s) returning current_scene, scene_started_at is not null, stage, updated_by"
    check("a teacher starts the show at a scene, and its clock starts with it",
          attempt(ben, start, (r1, rc, "arrive")) and last_rows == [("arrive", True, "scene", people["ben"])])
    check("a session has one show", not attempt(ben, start, (r1, rc, "show")))
    check("a show belongs to a session of its own cohort", not attempt(ben, start, (ro1, rc, "arrive")))
    check("a teacher moves the show to the next scene, and the clock starts again",
          attempt(ben, "update public.show_state set current_scene = 'show' where session_id = %s returning current_scene, scene_started_at is not null", (r1,))
          and last_rows == [("show", True)])
    check("a teacher stops this scene's clock",
          attempt(ben, "update public.show_state set scene_started_at = null where session_id = %s returning scene_started_at", (r1,)) and last_rows == [(None,)])
    check("and restarts it from the database's own time, not the one the page sends",
          attempt(ben, "update public.show_state set scene_started_at = '2000-01-01' where session_id = %s returning scene_started_at > '2001-01-01'", (r1,)) and last_rows == [(True,)])
    attempt(ben, "update public.show_state set scene_started_at = null where session_id = %s returning 1", (r1,))
    check("a stopped clock resumes from a start the page sends in the recent past",
          attempt(ben, "update public.show_state set scene_started_at = now() - interval '90 seconds' where session_id = %s returning abs(extract(epoch from (now() - scene_started_at)) - 90) < 2", (r1,)) and last_rows == [(True,)])
    attempt(ben, "update public.show_state set scene_started_at = null where session_id = %s returning 1", (r1,))
    check("a start a little ahead is kept, so +30 sec can give a part more than its minutes",
          attempt(ben, "update public.show_state set scene_started_at = now() + interval '30 seconds' where session_id = %s returning abs(extract(epoch from (scene_started_at - now())) - 30) < 2", (r1,)) and last_rows == [(True,)])
    check("but never more than an hour ahead of the database's own now",
          attempt(ben, "update public.show_state set scene_started_at = now() + interval '3 hours' where session_id = %s returning scene_started_at <= now() + interval '1 hour'", (r1,)) and last_rows == [(True,)])
    check("a teacher pins a question of this session on the main stage",
          attempt(ben, "update public.show_state set stage = 'answers', stage_ref = %s where session_id = %s returning stage", (rk, r1)) and last_rows == [("answers",)])
    check("a question from another session cannot go on this main stage",
          not attempt(ben, "update public.show_state set stage = 'answers', stage_ref = %s where session_id = %s", (rk_other, r1)))
    check("a teacher pins someone's work from the wings",
          attempt(ben, "update public.show_state set stage = 'presenter', stage_ref = %s where session_id = %s returning stage", (rq, r1)) and last_rows == [("presenter",)])
    check("a pin must name what it pins",
          not attempt(ben, "update public.show_state set stage = 'answers', stage_ref = null where session_id = %s", (r1,)))
    check("the main stage can only show what it knows how to",
          not attempt(ben, "update public.show_state set stage = 'video', stage_ref = null where session_id = %s", (r1,)))
    check("a teacher puts where everyone is on the path on the main stage",
          attempt(ben, "update public.show_state set stage = 'path', stage_ref = null where session_id = %s returning stage", (r1,)) and last_rows == [("path",)])
    check("and every rehearsal room at a glance",
          attempt(ben, "update public.show_state set stage = 'rooms', stage_ref = null where session_id = %s returning stage", (r1,)) and last_rows == [("rooms",)])
    check("neither names a row",
          not attempt(ben, "update public.show_state set stage = 'rooms', stage_ref = %s where session_id = %s", (rk, r1)))
    check("a teacher returns the main stage to following the scene",
          attempt(ben, "update public.show_state set stage = 'scene', stage_ref = null where session_id = %s returning stage", (r1,)) and last_rows == [("scene",)])
    check("a show cannot move to another session",
          not attempt(ben, "update public.show_state set session_id = %s where session_id = %s", (ro1, r1)))
    bea = as_user("bea")
    bea.execute("select current_scene, stage from public.show_state where session_id = %s", (r1,))
    check("someone in the cohort follows the show", bea.fetchall() == [("show", "scene")])
    check("a student cannot move the show",
          attempt(bea, "update public.show_state set current_scene = 'value' where session_id = %s returning session_id", (r1,)) and last_rows == [])
    check("a student cannot start a show",
          not attempt(bea, start, (ro1, roc, "arrive")))
    check("a student cannot end the show",
          attempt(bea, "delete from public.show_state where session_id = %s returning session_id", (r1,)) and last_rows == [])
    dee = as_user("dee")
    dee.execute("select count(*) from public.show_state where cohort_id = %s", (rc,))
    check("someone outside the cohort cannot see its show", dee.fetchone()[0] == 0)
    anon = as_user(None)
    anon.execute("select count(*) from public.show_state")
    check("someone signed out cannot see any show", anon.fetchone()[0] == 0)
    ben_agent = as_agent("ben")
    ben_agent.execute("select current_scene from public.show_state where session_id = %s", (r1,))
    check("a teacher's agent can see where the show is", ben_agent.fetchall() == [("show",)])
    check("a teacher's agent cannot move the show",
          attempt(ben_agent, "update public.show_state set current_scene = 'value' where session_id = %s returning session_id", (r1,)) and last_rows == [])
    check("a teacher's agent cannot start a show", not attempt(ben_agent, start, (ro1, roc, "arrive")))
    check("a teacher's agent cannot end the show",
          attempt(ben_agent, "delete from public.show_state where session_id = %s returning session_id", (r1,)) and last_rows == [])
    # Ending the session (migration 20261226040000).
    ben = as_user("ben")
    ended = "update public.show_state set ended_at = '2000-01-01' where session_id = %s returning ended_at > now() - interval '1 minute'"
    check("a teacher ends the session, at the database's own time, not the one the page sends",
          attempt(ben, ended, (r1,)) and last_rows == [(True,)])
    check("a clock or a pin leaves it ended",
          attempt(ben, "update public.show_state set scene_started_at = now(), stage = 'welcome' where session_id = %s returning ended_at is not null", (r1,)) and last_rows == [(True,)])
    check("moving the show starts it again",
          attempt(ben, "update public.show_state set current_scene = 'check' where session_id = %s returning ended_at", (r1,)) and last_rows == [(None,)])
    attempt(ben, ended, (r1,))
    check("so does moving a slide",
          attempt(ben, "update public.show_state set slide = slide + 1 where session_id = %s returning ended_at", (r1,)) and last_rows == [(None,)])
    attempt(ben, ended, (r1,))
    check("a teacher takes the end back",
          attempt(ben, "update public.show_state set ended_at = null where session_id = %s returning ended_at", (r1,)) and last_rows == [(None,)])
    bea = as_user("bea")
    check("a learner cannot end the session",
          attempt(bea, "update public.show_state set ended_at = now() where session_id = %s returning session_id", (r1,)) and last_rows == [])
    ben = as_user("ben")
    attempt(ben, start, (ro1, roc, "arrive"))
    ben.execute("update public.cohorts set status = 'finished' where id = %s", (rc,))
    su9 = conn.cursor(); su9.execute("reset role")
    su9.execute("select count(*) from public.show_state where cohort_id = %s", (rc,))
    check("the show goes when the cohort finishes", su9.fetchone()[0] == 0)
    su9.execute("select count(*) from public.show_state where cohort_id = %s", (roc,))
    check("and another cohort's show stays", su9.fetchone()[0] == 1)

    # The question bank (migration 20261004080000): a teacher's own
    # questions and a cohort's, six kinds asked in the moment, answers
    # that fit their kind, edits until the first answer, and results with
    # no names. bea is a student; kofi is a teacher who co-teaches; dee is
    # outside the cohort.
    def rows_as(name, sql, args=()):
        cur = as_user(name)
        cur.execute(sql, args)
        return cur.fetchall()

    if "hana" not in people:
        uid = str(uuid.uuid4())
        su.execute("reset role")
        su.execute("insert into auth.users (id, raw_user_meta_data) values (%s, %s)",
                   (uid, '{"user_name": "hana", "provider_id": "%d"}' % (abs(hash("hana")) % 10**8)))
        people["hana"] = uid
    ben = as_user("ben")
    attempt(as_user("ben"), "insert into public.cohorts (slug, title, created_by, status) values ('bank-test', 'Bank', %s, 'open') returning id", (people["ben"],))
    bc = last_rows[0][0]
    attempt(as_user("ben"), "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (bc,))
    b1 = last_rows[0][0]
    attempt(as_user("kofi"), "insert into public.cohorts (slug, title, created_by, status) values ('bank-kofi', 'Kofi', %s, 'open') returning id", (people["kofi"],))
    kc = last_rows[0][0]
    bea = as_user("bea")
    attempt(as_user("bea"), "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (bc, people["bea"]))
    attempt(as_user("hana"), "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (bc, people["hana"]))
    addq = "insert into public.questions (cohort_id, kind, prompt, choices, points, owner_id) values (%s, %s, %s, %s, %s, %s) returning id, owner_id"
    ben = as_user("ben")
    check("a teacher keeps a question of their own in the bank",
          attempt(as_user("ben"), addq, (None, "choice", "Which part is hardest?", ["Writing it down", "Proving it", "Living with it"], None, people["ben"])) and last_rows[0][1] == people["ben"])
    own_q = last_rows[0][0]
    check("and one for a cohort they teach",
          attempt(as_user("ben"), addq, (bc, "rank", "Put these in order", ["Speed", "Care", "Cost"], None, people["ben"])))
    cohort_q = last_rows[0][0]
    check("a scale question with words for its ends",
          attempt(as_user("ben"), addq, (None, "scale", "How sure are you?", ["Not at all", "Completely"], 5, people["ben"])))
    check("a words question, with no choices",
          attempt(as_user("ben"), addq, (None, "words", "One word for today", None, None, people["ben"])))
    check("a question with one choice is refused",
          not attempt(as_user("ben"), addq, (None, "choice", "Only one?", ["Only"], None, people["ben"])))
    check("a question in someone's own words has no choices",
          not attempt(as_user("ben"), addq, (None, "short", "Why?", ["A", "B"], None, people["ben"])))
    check("a scale has three to ten points",
          not attempt(as_user("ben"), addq, (None, "scale", "How sure?", None, 2, people["ben"])) and
          not attempt(as_user("ben"), addq, (None, "scale", "How sure?", None, 11, people["ben"])))
    check("nine choices is too many",
          not attempt(as_user("ben"), addq, (None, "multi", "Which?", list("abcdefghi"), None, people["ben"])))
    check("a question is only of the six kinds",
          not attempt(as_user("ben"), addq, (None, "essay", "Write", None, None, people["ben"])))
    check("a teacher cannot put a question in a cohort they do not teach",
          not attempt(as_user("ben"), addq, (kc, "short", "Hello?", None, None, people["ben"])))
    check("a question is written in the name of the person writing it",
          attempt(as_user("ben"), addq, (None, "short", "Who wrote this?", None, None, people["kofi"])) and last_rows[0][1] == people["ben"])
    check("a student cannot keep a bank",
          not attempt(as_user("bea"), addq, (None, "short", "Mine?", None, None, people["bea"])))
    check("a student never reads the bank, their cohort's included", rows_as("bea", "select count(*) from public.questions") == [(0,)])
    check("another teacher reads neither someone's own questions nor a cohort they do not teach",
          rows_as("kofi", "select count(*) from public.questions where id in (%s, %s)", (own_q, cohort_q)) == [(0,)])
    attempt(as_user("ben"), "insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (bc, people["kofi"]))
    check("a co-teacher reads the cohort's questions, and not the other teacher's own",
          rows_as("kofi", "select id from public.questions where id in (%s, %s)", (own_q, cohort_q)) == [(cohort_q,)])
    check("a co-teacher edits a cohort question",
          attempt(as_user("kofi"), "update public.questions set prompt = 'Put these in your order' where id = %s returning prompt", (cohort_q,)) and len(last_rows) == 1)
    check("but cannot take it into their own library, since they did not write it",
          not attempt(as_user("kofi"), "update public.questions set cohort_id = null where id = %s", (cohort_q,)))
    check("a question cannot change hands",
          not attempt(as_user("kofi"), "update public.questions set owner_id = %s where id = %s", (people["kofi"], cohort_q)))
    check("a teacher moves their own question into a cohort they teach",
          attempt(as_user("ben"), "update public.questions set cohort_id = %s where id = %s returning cohort_id", (bc, own_q)) and last_rows == [(bc,)])
    attempt(as_user("ben"), "update public.questions set cohort_id = null where id = %s", (own_q,))
    check("a teacher's agent reads their bank",
          (lambda c: (c.execute("select count(*) from public.questions where id = %s", (own_q,)), c.fetchone()[0])[1])(as_agent("ben")) == 1)
    check("and cannot add to it, change it, or delete from it",
          not attempt(as_agent("ben"), addq, (None, "short", "Agent?", None, None, people["ben"]))
          and attempt(as_agent("ben"), "update public.questions set prompt = 'x' where id = %s returning id", (own_q,)) and last_rows == []
          and attempt(as_agent("ben"), "delete from public.questions where id = %s returning id", (own_q,)) and last_rows == [])

    ask = "insert into public.live_checks (cohort_id, session_id, created_by, kind, prompt, choices, points, question_id) values (%s, %s, %s, %s, %s, %s, %s, %s) returning id, kind"
    ben = as_user("ben")
    check("a page that does not say the kind asks the old way",
          attempt(as_user("ben"), "insert into public.live_checks (cohort_id, session_id, created_by, prompt, choices) values (%s, %s, %s, 'Which?', array['A', 'B']) returning kind", (bc, b1, people["ben"])) and last_rows == [("choice",)]
          and attempt(as_user("ben"), "insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'Why?') returning kind", (bc, b1, people["ben"])) and last_rows == [("short",)])
    check("a teacher asks a question from the bank, as a copy",
          attempt(as_user("ben"), ask, (bc, b1, people["ben"], "rank", "Put these in order", ["Speed", "Care", "Cost"], None, cohort_q)))
    k_rank = last_rows[0][0]
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "multi", "Which did you try?", ["Tests", "Docs", "Logs"], None, None)); k_multi = last_rows[0][0]
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "scale", "How sure?", None, 5, None)); k_scale = last_rows[0][0]
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "words", "One word", None, None, None)); k_words = last_rows[0][0]
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "choice", "Pick one", ["Yes", "No"], None, None)); k_choice = last_rows[0][0]
    check("a question asked must have its kind's shape",
          not attempt(as_user("ben"), ask, (bc, b1, people["ben"], "scale", "How sure?", None, None, None)))
    check("a teacher edits a question before anyone answers",
          attempt(as_user("ben"), "update public.live_checks set prompt = 'Which did you use?', choices = array['Tests', 'Docs', 'Logs', 'Nothing'] where id = %s returning prompt", (k_multi,)) and last_rows == [("Which did you use?",)])
    check("and the bank question it came from stays as it was",
          attempt(as_user("ben"), "update public.live_checks set prompt = 'Order these' where id = %s returning id", (k_rank,))
          and rows_as("ben", "select prompt from public.questions where id = %s", (cohort_q,)) == [("Put these in your order",)])
    answer = "insert into public.live_answers (check_id, cohort_id, user_id, choice, body, value) values (%s, %s, %s, %s, %s, %s::jsonb) returning id"
    bea = as_user("bea")
    check("a student picks more than one",
          attempt(as_user("bea"), answer, (k_multi, bc, people["bea"], None, None, "[1, 4]")))
    check("but not the same choice twice, none, or one that does not exist",
          not attempt(as_user("bea"), "update public.live_answers set value = '[1, 1]' where check_id = %s returning id", (k_multi,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[]' where check_id = %s returning id", (k_multi,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[5]' where check_id = %s returning id", (k_multi,)))
    check("nor a choice number in place of a list",
          not attempt(as_user("bea"), "update public.live_answers set value = null, choice = 1 where check_id = %s returning id", (k_multi,)))
    check("a student puts every choice in their order",
          attempt(as_user("bea"), answer, (k_rank, bc, people["bea"], None, None, "[2, 1, 3]")))
    check("and must place every one",
          not attempt(as_user("bea"), "update public.live_answers set value = '[2, 1]' where check_id = %s returning id", (k_rank,)))
    check("a student picks a point on the scale",
          attempt(as_user("bea"), answer, (k_scale, bc, people["bea"], 5, None, None)))
    check("and not one past its end",
          not attempt(as_user("bea"), "update public.live_answers set choice = 6 where check_id = %s returning id", (k_scale,)))
    check("a student gives a few words",
          attempt(as_user("bea"), answer, (k_words, bc, people["bea"], None, "Calm", None)))
    check("and not a paragraph",
          not attempt(as_user("bea"), "update public.live_answers set body = %s where check_id = %s returning id", ("x" * 61, k_words)))
    check("a one-choice answer cannot carry a list besides",
          not attempt(as_user("bea"), answer, (k_choice, bc, people["bea"], 1, None, "[1]")))
    hana = as_user("hana")
    attempt(as_user("hana"), answer, (k_multi, bc, people["hana"], None, None, "[1]"))
    attempt(as_user("hana"), answer, (k_rank, bc, people["hana"], None, None, "[1, 2, 3]"))
    attempt(as_user("hana"), answer, (k_words, bc, people["hana"], None, "  CALM ", None))
    ben = as_user("ben")
    check("once someone has answered, the question cannot change",
          not attempt(as_user("ben"), "update public.live_checks set prompt = 'Something else' where id = %s", (k_multi,))
          and not attempt(as_user("ben"), "update public.live_checks set choices = array['A', 'B'] where id = %s", (k_multi,)))
    check("but it can still be closed and opened again",
          attempt(as_user("ben"), "update public.live_checks set state = 'closed' where id = %s returning state", (k_scale,)) and last_rows == [("closed",)]
          and attempt(as_user("ben"), "update public.live_checks set state = 'open' where id = %s returning state", (k_scale,)))
    check("a question stays with the bank question it was asked from",
          not attempt(as_user("ben"), "update public.live_checks set question_id = %s where id = %s", (own_q, k_multi)))
    def outcome(cur, k):
        cur.execute("select public.check_results(%s)", (k,))
        return cur.fetchone()[0]
    r = outcome(as_user("ben"), k_multi)
    check("the teacher sees how many chose each choice, with no names",
          r == {"kind": "multi", "total": 2, "counts": [2, 0, 0, 1]})
    check("each choice's average place, for an order",
          outcome(as_user("ben"), k_rank) == {"kind": "rank", "total": 2, "places": [1.5, 1.5, 3]})
    check("the words together, however they were typed",
          outcome(as_user("ben"), k_words) == {"kind": "words", "total": 2, "words": [{"word": "calm", "count": 2}]})
    check("each point on a scale",
          outcome(as_user("ben"), k_scale) == {"kind": "scale", "total": 1, "counts": [0, 0, 0, 0, 1]})
    attempt(as_user("bea"), "insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'x')", (bc, b1, people["bea"]))
    bea = as_user("bea")
    check("a student sees no results until the teacher shows them", outcome(as_user("bea"), k_multi) is None)
    as_user("ben").execute("update public.live_checks set show_tally = true where id = %s", (k_words,))
    check("and then the same results everyone sees", outcome(as_user("bea"), k_words)["words"] == [{"word": "calm", "count": 2}])
    attempt(as_user("ben"), "insert into public.live_checks (cohort_id, session_id, created_by, prompt, show_tally) values (%s, %s, %s, 'In your words?', true) returning id", (bc, b1, people["ben"]))
    k_short = last_rows[0][0]
    # The rerun (R17, migration 20261006010000): asked again in its own session only.
    rerun = "insert into public.live_checks (cohort_id, session_id, created_by, prompt, choices, rerun_of) values (%s, %s, %s, 'Which?', array['A', 'B'], %s) returning rerun_of"
    check("a teacher asks a question again, naming the one it repeats",
          attempt(as_user("ben"), rerun, (bc, b1, people["ben"], k_short)) and last_rows == [(k_short,)])
    attempt(as_user("ben"), "insert into public.sessions (cohort_id, number) values (%s, 9) returning id", (bc,))
    other_session = last_rows[0][0]
    check("a rerun cannot repeat a question from another session",
          not attempt(as_user("ben"), rerun, (bc, other_session, people["ben"], k_short)))
    check("a student still cannot ask one", not attempt(as_user("bea"), rerun, (bc, b1, people["bea"], k_short)))
    attempt(as_user("bea"), answer, (k_short, bc, people["bea"], None, "Because I could not tell", None))
    check("short answers are only ever counted, never shown",
          outcome(as_user("bea"), k_short) == {"kind": "short", "total": 1})
    check("someone outside the cohort sees no results", outcome(as_user("dee"), k_words) is None)
    # Put a dot on it (migration 20261203040000): a place on the part's
    # picture, one to three dots each, shown with no names.
    check("a dot question places one to three dots, and has no choices",
          attempt(as_user("ben"), addq, (None, "dot", "Where is the bug?", None, 1, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "dot", "Where is the bug?", ["A", "B"], 1, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "dot", "Where is the bug?", None, 4, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "dot", "Where is the bug?", None, None, people["ben"])))
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "dot", "Where do you stand?", None, 2, None)); k_dot = last_rows[0][0]
    check("a student places their dots on the picture",
          attempt(as_user("bea"), answer, (k_dot, bc, people["bea"], None, None, '[{"x": 0.25, "y": 0.5}, {"x": 1, "y": 0}]')))
    check("and no more than the question allows, none off the picture, and nothing in a dot but where it is",
          not attempt(as_user("bea"), "update public.live_answers set value = '[{\"x\": 0.1, \"y\": 0.1}, {\"x\": 0.2, \"y\": 0.2}, {\"x\": 0.3, \"y\": 0.3}]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"x\": 1.5, \"y\": 0}]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"x\": -0.1, \"y\": 0}]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"x\": 0.5}]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"x\": 0.5, \"y\": 0.5, \"who\": \"bea\"}]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"x\": \"0.5\", \"y\": 0.5}]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[[0.5, 0.5]]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[1]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[]' where check_id = %s returning id", (k_dot,))
          and not attempt(as_user("bea"), "update public.live_answers set value = null, choice = 1 where check_id = %s returning id", (k_dot,)))
    attempt(as_user("hana"), answer, (k_dot, bc, people["hana"], None, None, '[{"x": 0.75, "y": 0.25}]'))
    check("the teacher sees every dot, sorted across the picture, with no names",
          outcome(as_user("ben"), k_dot) == {"kind": "dot", "total": 2, "dots": [{"x": 0.25, "y": 0.5}, {"x": 0.75, "y": 0.25}, {"x": 1, "y": 0}]})
    check("a student sees no one's dots until the teacher shows them", outcome(as_user("bea"), k_dot) is None)
    as_user("ben").execute("update public.live_checks set show_tally = true where id = %s", (k_dot,))
    check("and then every dot, the same as the teacher", len(outcome(as_user("bea"), k_dot)["dots"]) == 3)
    # Mark it up (migration 20261203050000): strokes on the part's picture,
    # one to three each, shown with no names and in no order.
    check("a mark question draws one to three marks, and has no choices",
          attempt(as_user("ben"), addq, (None, "mark", "Circle what you would cut", None, 3, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "mark", "Circle what you would cut", ["A", "B"], 1, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "mark", "Circle what you would cut", None, 4, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "mark", "Circle what you would cut", None, None, people["ben"])))
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "mark", "Underline the claim you doubt", None, 2, None)); k_mark = last_rows[0][0]
    check("a student draws their marks on the picture",
          attempt(as_user("bea"), answer, (k_mark, bc, people["bea"], None, None, '[{"pts": [[0.5, 0.5], [0.6, 0.55], [0.7, 0.5]]}, {"pts": [[0, 1], [1, 0]]}]')))
    long_stroke = json.dumps([{"pts": [[i / 300, 0.5] for i in range(201)]}])
    check("and no more marks than the question allows, each 2 to 200 points on the picture, and nothing in a mark but its points",
          not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0, 0], [1, 1]]}, {\"pts\": [[0, 0], [1, 1]]}, {\"pts\": [[0, 0], [1, 1]]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5]]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = %s::jsonb where check_id = %s returning id", (long_stroke, k_mark))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5], [1.5, 0.5]]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5], [-0.1, 0.5]]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5], [0.5]]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5], [0.5, 0.5, 0.5]]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5], [\"0.5\", 0.5]]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5], {\"x\": 0.5}]}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": [[0.5, 0.5], [0.6, 0.6]], \"who\": \"bea\"}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"pts\": \"a line\"}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[[[0.5, 0.5], [0.6, 0.6]]]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[{\"x\": 0.5, \"y\": 0.5}]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[]' where check_id = %s returning id", (k_mark,))
          and not attempt(as_user("bea"), "update public.live_answers set value = null, choice = 1 where check_id = %s returning id", (k_mark,)))
    attempt(as_user("hana"), answer, (k_mark, bc, people["hana"], None, None, '[{"pts": [[0.25, 0.75], [0.3, 0.8]]}]'))
    check("the teacher sees every mark, by where it starts, with no names",
          outcome(as_user("ben"), k_mark) == {"kind": "mark", "total": 2, "marks": [
              {"pts": [[0, 1], [1, 0]]}, {"pts": [[0.25, 0.75], [0.3, 0.8]]}, {"pts": [[0.5, 0.5], [0.6, 0.55], [0.7, 0.5]]}]})
    check("a student sees no one's marks until the teacher shows them", outcome(as_user("bea"), k_mark) is None)
    as_user("ben").execute("update public.live_checks set show_tally = true where id = %s", (k_mark,))
    check("and then every mark, the same as the teacher", len(outcome(as_user("bea"), k_mark)["marks"]) == 3)
    # Sort into groups (migration 20261204060000): two to four piles, then
    # two to twelve cards, as the choices, with points the number of piles.
    check("a sort has two to four named piles, then two to twelve cards",
          attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", ["Keep", "Cut", "Intro", "Demo"], 2, people["ben"]))
          and attempt(as_user("ben"), addq, (None, "sort", "Where?", ["A", "B", "C", "D", "x1", "x2", "x3", "x4", "x5", "x6", "x7", "x8", "x9", "x10", "x11", "x12"], 4, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", ["Keep", "Cut", "Intro"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", ["Keep", "Intro", "Demo"], 1, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", ["A", "B", "C", "D", "E", "x1", "x2"], 5, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "sort", "Where?", ["A", "B", "x1", "x2", "x3", "x4", "x5", "x6", "x7", "x8", "x9", "x10", "x11", "x12", "x13"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", ["Keep", "Keep", "Intro", "Demo"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", ["K" * 61, "Cut", "Intro", "Demo"], 2, people["ben"]))
          and attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", ["Keep", "Cut", "I" * 120, "Demo"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "sort", "Keep or cut?", None, 2, people["ben"])))
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "sort", "Keep, cut, or not sure?", ["Keep", "Cut", "Not sure", "The intro", "The demo", "The quiz"], 3, None)); k_sort = last_rows[0][0]
    check("a student puts every card in a pile",
          attempt(as_user("bea"), answer, (k_sort, bc, people["bea"], None, None, '[1, 2, 2]')))
    check("and only every card, each in a pile that exists, as whole numbers",
          not attempt(as_user("bea"), "update public.live_answers set value = '[1, 2]' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[1, 2, 2, 1]' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[1, 2, 4]' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[1, 2, 0]' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[1, 2, 1.5]' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[1, 2, \"2\"]' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '[1, 2, null]' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = '{\"a\": 1}' where check_id = %s returning id", (k_sort,))
          and not attempt(as_user("bea"), "update public.live_answers set value = null, choice = 1 where check_id = %s returning id", (k_sort,))
          and attempt(as_user("bea"), "update public.live_answers set value = '[1, 1, 3]' where check_id = %s returning id", (k_sort,)))
    attempt(as_user("hana"), answer, (k_sort, bc, people["hana"], None, None, '[1, 2, 3]'))
    check("the teacher sees, for each card, how many put it in each pile, with no names",
          outcome(as_user("ben"), k_sort) == {"kind": "sort", "total": 2, "piles": [[2, 0, 0], [1, 1, 0], [0, 0, 2]]})
    check("a student sees no sort until the teacher shows it", outcome(as_user("bea"), k_sort) is None)
    # See the answers after answering: each person, once their answer is in.
    as_user("ben").execute("update public.live_checks set see_after = true where id = %s", (k_sort,))
    check("with See the answers after answering, a student who has answered sees the results, the same as the teacher",
          outcome(as_user("bea"), k_sort) == outcome(as_user("ben"), k_sort))
    check("but never someone outside the cohort", outcome(as_user("dee"), k_sort) is None)
    attempt(as_user("ben"), ask, (bc, b1, people["ben"], "choice", "Which first?", ["A", "B"], None, None)); k_after = last_rows[0][0]
    as_user("ben").execute("update public.live_checks set see_after = true where id = %s", (k_after,))
    check("a student who has not answered a See after question sees nothing yet", outcome(as_user("bea"), k_after) is None)
    attempt(as_user("bea"), answer, (k_after, bc, people["bea"], 2, None, None))
    check("and the counts once they answer, with no names", outcome(as_user("bea"), k_after) == {"kind": "choice", "total": 1, "counts": [0, 1]})
    attempt(as_user("bea"), "delete from public.live_answers where check_id = %s returning id", (k_after,))
    check("and nothing again once they take their answer back", outcome(as_user("bea"), k_after) is None)
    check("still no one else's answers in the table itself",
          rows_as("bea", "select count(*) from public.live_answers where check_id = %s", (k_sort,)) == [(1,)])
    check("only a teacher turns See after on",
          not attempt(as_user("bea"), "update public.live_checks set see_after = false where id = %s returning id", (k_sort,)) or last_rows == [])
    # Weigh it up (migration 20261226050000).
    def asked(kind, prompt, choices, points):
        attempt(as_user("ben"), ask, (bc, b1, people["ben"], kind, prompt, choices, points, None))
        return last_rows[0][0]
    def change(who, k, value):
        return attempt(as_user(who), "update public.live_answers set value = %s::jsonb where check_id = %s returning id", (value, k)) and last_rows != []
    check("a balance has two named sides, then two to eight reasons",
          attempt(as_user("ben"), addq, (None, "weigh", "Does it stay?", ["Keep it", "Leave it out", "r1", "r2"], 2, people["ben"]))
          and attempt(as_user("ben"), addq, (None, "weigh", "Does it stay?", ["Keep it", "Leave it out"] + ["r%d" % i for i in range(8)], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "weigh", "Does it stay?", ["Keep it", "Leave it out", "r1"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "weigh", "Does it stay?", ["Keep it", "Leave it out"] + ["r%d" % i for i in range(9)], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "weigh", "Does it stay?", ["Same", "Same", "r1", "r2"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "weigh", "Does it stay?", ["K" * 61, "Leave it out", "r1", "r2"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "weigh", "Does it stay?", ["Keep it", "Leave it out", "r1", "r2"], 3, people["ben"])))
    k_weigh = asked("weigh", "Does it stay?", ["Keep it", "Leave it out", "My sister asked", "It costs a day", "It is fun"], 2)
    check("a learner weighs each reason on a side, or leaves it off",
          attempt(as_user("bea"), answer, (k_weigh, bc, people["bea"], None, None, '[-3, 1, 0]')))
    check("and never past the heaviest, never an empty balance, and one number for each reason",
          not change("bea", k_weigh, '[-4, 1, 0]') and not change("bea", k_weigh, '[0, 0, 0]') and not change("bea", k_weigh, '[1, 1]')
          and not change("bea", k_weigh, '[1, 1, 1, 1]') and not change("bea", k_weigh, '[1.5, 1, 0]') and not change("bea", k_weigh, '["1", 1, 0]')
          and not change("bea", k_weigh, '[null, 1, 0]') and not change("bea", k_weigh, '{"a": 1}'))
    attempt(as_user("hana"), answer, (k_weigh, bc, people["hana"], None, None, '[-1, -2, 2]'))
    check("the leader reads, for each reason, how many weighed it on each side and how heavily, with no names",
          outcome(as_user("ben"), k_weigh) == {"kind": "weigh", "total": 2, "weights": [[2, 4, 0, 0], [1, 2, 1, 1], [0, 0, 1, 2]]})
    check("a learner sees nobody else's weights until the leader shows them", outcome(as_user("bea"), k_weigh) is None)
    check("and cannot change anyone else's",
          not attempt(as_user("bea"), "update public.live_answers set value = '[3, 3, 3]' where check_id = %s and user_id = %s returning id", (k_weigh, people["hana"])) or last_rows == [])
    lift = "update public.live_checks set lifted = %s where id = %s returning id"
    check("a leader takes a reason off everyone's balance", attempt(as_user("ben"), lift, ([1], k_weigh)) and last_rows != [])
    check("a learner reads what is off", rows_as("bea", "select lifted from public.live_checks where id = %s", (k_weigh,)) == [([1],)])
    check("and never takes one off for everyone", not attempt(as_user("bea"), lift, ([], k_weigh)) or last_rows == [])
    check("only a reason a balance could hold comes off",
          not attempt(as_user("ben"), lift, ([0], k_weigh)) and not attempt(as_user("ben"), lift, ([9], k_weigh)))
    as_user("ben").execute("update public.live_checks set show_tally = true where id = %s", (k_weigh,))
    check("shown, everyone in the cohort sees the same balance, and nobody outside it does",
          outcome(as_user("bea"), k_weigh) == outcome(as_user("ben"), k_weigh) and outcome(as_user("dee"), k_weigh) is None)

    scene = "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, %s, 'question', 'Check', 5, %s::jsonb) returning id"
    check("a question scene carries its kind, its scale, and the bank question it came from",
          attempt(as_user("ben"), scene, (bc, b1, 0, json.dumps({"prompt": "How sure?", "kind": "scale", "points": 5, "options": ["Not at all", "Completely"], "question_id": str(own_q)}))))
    check("and not a kind there is not",
          not attempt(as_user("ben"), scene, (bc, b1, 1, json.dumps({"prompt": "x", "kind": "essay"})))
          and not attempt(as_user("ben"), scene, (bc, b1, 1, json.dumps({"prompt": "x", "kind": "scale", "points": 12})))
          and not attempt(as_user("ben"), scene, (bc, b1, 1, json.dumps({"prompt": "x", "question_id": "not-an-id"}))))
    # Place your stones (migration 20261226060000).
    check("stones go to two to six places of their own names, three to ten each",
          attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A", "B"], 3, people["ben"]))
          and attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A", "B", "C", "D", "E", "F"], 10, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A"], 5, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A", "A"], 5, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A", "B", "C", "D", "E", "F", "G"], 5, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A", "B"], 2, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A", "B"], 11, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "spend", "Where do they go?", ["A", "B"], None, people["ben"])))
    k_spend = asked("spend", "Where does our last hour go?", ["Design", "Building", "Testing"], 5)
    placed_in = "select public.stones_in(%s)"
    check("a learner places all of their stones, and may move them", attempt(as_user("bea"), answer, (k_spend, bc, people["bea"], None, None, '[5, 0, 0]')) and change("bea", k_spend, '[2, 3, 0]'))
    check("never more than they have, never fewer, and never fewer than none on a place",
          not change("bea", k_spend, '[3, 3, 0]') and not change("bea", k_spend, '[1, 3, 0]') and not change("bea", k_spend, '[0, 0, 0]')
          and not change("bea", k_spend, '[-1, 6, 0]') and not change("bea", k_spend, '[2, 3]') and not change("bea", k_spend, '[2, 3, 0, 0]')
          and not change("bea", k_spend, '[2.5, 2.5, 0]') and not change("bea", k_spend, '["2", 3, 0]') and not change("bea", k_spend, '[null, 5, 0]'))
    attempt(as_user("hana"), answer, (k_spend, bc, people["hana"], None, None, '[0, 4, 1]'))
    check("before the leader shows them, a learner reads how many people have placed theirs, and not where",
          rows_as("bea", placed_in, (k_spend,)) == [(2,)] and outcome(as_user("bea"), k_spend) is None)
    check("nobody outside the cohort reads even that", rows_as("dee", placed_in, (k_spend,)) == [(None,)])
    check("and it says nothing about any other kind of question, which keeps its count for the leader", rows_as("bea", placed_in, (k_weigh,)) == [(None,)])
    check("a learner cannot move anyone else's",
          not attempt(as_user("bea"), "update public.live_answers set value = '[5, 0, 0]' where check_id = %s and user_id = %s returning id", (k_spend, people["hana"])) or last_rows == [])
    check("or read them", rows_as("bea", "select user_id::text from public.live_answers where check_id = %s", (k_spend,)) == [(str(people["bea"]),)])
    check("the leader reads how many people put stones on each place, and how many", outcome(as_user("ben"), k_spend) == {"kind": "spend", "total": 2, "stones": [[1, 2], [2, 7], [1, 1]]})
    as_user("ben").execute("update public.live_checks set show_tally = true where id = %s", (k_spend,))
    check("shown, everyone in the cohort sees where they fell, and nobody outside it does",
          outcome(as_user("bea"), k_spend) == outcome(as_user("ben"), k_spend) and outcome(as_user("dee"), k_spend) is None)

    check("a part can plan stones with its places still to come, and never without how many stones, or too many places",
          attempt(as_user("ben"), scene, (bc, b1, 31, json.dumps({"prompt": "Where?", "kind": "spend", "points": 5, "options": []})))
          and attempt(as_user("ben"), scene, (bc, b1, 32, json.dumps({"prompt": "Where?", "kind": "spend", "points": 10, "options": ["A", "B"]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 33, json.dumps({"prompt": "Where?", "kind": "spend", "options": ["A", "B"]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 33, json.dumps({"prompt": "Where?", "kind": "spend", "points": 5, "options": ["i%d" % i for i in range(7)]}))))

    # Tie ideas together (migration 20261226070000).
    check("ties are between three to twelve ideas, each written once, with no points",
          attempt(as_user("ben"), addq, (None, "tie", "What belongs together?", ["a", "b", "c"], None, people["ben"]))
          and attempt(as_user("ben"), addq, (None, "tie", "What belongs together?", ["i%d" % i for i in range(12)], None, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "tie", "What belongs together?", ["a", "b"], None, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "tie", "What belongs together?", ["a", "b", "b"], None, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "tie", "What belongs together?", ["a", "b", "c"], 5, people["ben"]))
          and not attempt(as_user("ben"), addq, (None, "tie", "What belongs together?", ["i%d" % i for i in range(13)], None, people["ben"])))
    k_tie = asked("tie", "What belongs together?", ["a", "b", "c", "d"], None)
    check("a learner ties ideas together, and may change it", attempt(as_user("bea"), answer, (k_tie, bc, people["bea"], None, None, '[[3, 4]]')) and change("bea", k_tie, '[[1, 2], [3, 4]]'))
    check("each tie is between two ideas there are, the smaller number first, and none twice",
          not change("bea", k_tie, '[[2, 1]]') and not change("bea", k_tie, '[[1, 1]]') and not change("bea", k_tie, '[[1, 5]]') and not change("bea", k_tie, '[[0, 1]]')
          and not change("bea", k_tie, '[[1, 2], [1, 2]]') and not change("bea", k_tie, '[]') and not change("bea", k_tie, '[[1, 2, 3]]')
          and not change("bea", k_tie, '[1, 2]') and not change("bea", k_tie, '[["1", 2]]') and not change("bea", k_tie, '[[1.5, 2]]') and not change("bea", k_tie, '{"a": 1}'))
    attempt(as_user("hana"), answer, (k_tie, bc, people["hana"], None, None, '[[1, 2], [1, 3]]'))
    check("a learner sees nobody else's ties until the leader shows them, as counts or as rows",
          outcome(as_user("bea"), k_tie) is None and rows_as("bea", "select user_id::text from public.live_answers where check_id = %s", (k_tie,)) == [(str(people["bea"]),)])
    check("one learner cannot change another's ties",
          not attempt(as_user("bea"), "update public.live_answers set value = '[[1, 4]]' where check_id = %s and user_id = %s returning id", (k_tie, people["hana"])) or last_rows == [])
    check("the leader reads how many people tied each two ideas, with no names",
          outcome(as_user("ben"), k_tie) == {"kind": "tie", "total": 2, "ties": [[1, 2, 2], [1, 3, 1], [3, 4, 1]]})
    as_user("ben").execute("update public.live_checks set show_tally = true where id = %s", (k_tie,))
    check("once shown, a learner reads the same, and nobody outside the cohort does",
          outcome(as_user("bea"), k_tie) == outcome(as_user("ben"), k_tie) and outcome(as_user("dee"), k_tie) is None)
    check("a part can plan ties with the ideas still to come, and never too many",
          attempt(as_user("ben"), scene, (bc, b1, 34, json.dumps({"prompt": "What belongs together?", "kind": "tie", "options": []})))
          and attempt(as_user("ben"), scene, (bc, b1, 35, json.dumps({"prompt": "What belongs together?", "kind": "tie", "options": ["i%d" % i for i in range(12)]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 36, json.dumps({"prompt": "What belongs together?", "kind": "tie", "options": ["i%d" % i for i in range(13)]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 36, json.dumps({"prompt": "What belongs together?", "kind": "tie", "points": 5, "options": ["a", "b", "c"]}))))
    check("a part can plan a balance with its reasons still to come from the class, and never too many",
          attempt(as_user("ben"), scene, (bc, b1, 30, json.dumps({"prompt": "Does it stay?", "kind": "weigh", "points": 2, "options": ["Keep it", "Leave it out"]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 33, json.dumps({"prompt": "Does it stay?", "kind": "weigh", "points": 2})))
          and not attempt(as_user("ben"), scene, (bc, b1, 33, json.dumps({"prompt": "Does it stay?", "kind": "weigh", "points": 2, "options": ["Keep it", "Leave it out"] + ["r%d" % i for i in range(9)]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 33, json.dumps({"prompt": "x", "kind": "choice", "options": ["only one"]}))))
    check("a dot scene carries one to three dots, and a scale still needs three points",
          attempt(as_user("ben"), scene, (bc, b1, 2, json.dumps({"prompt": "Where?", "kind": "dot", "points": 2})))
          and attempt(as_user("ben"), scene, (bc, b1, 3, json.dumps({"prompt": "Where?", "kind": "dot"})))
          and not attempt(as_user("ben"), scene, (bc, b1, 4, json.dumps({"prompt": "Where?", "kind": "dot", "points": 4})))
          and not attempt(as_user("ben"), scene, (bc, b1, 4, json.dumps({"prompt": "x", "kind": "scale", "points": 2}))))
    check("a mark scene carries one to three marks",
          attempt(as_user("ben"), scene, (bc, b1, 5, json.dumps({"prompt": "Circle it", "kind": "mark", "points": 3})))
          and attempt(as_user("ben"), scene, (bc, b1, 6, json.dumps({"prompt": "Circle it", "kind": "mark"})))
          and not attempt(as_user("ben"), scene, (bc, b1, 7, json.dumps({"prompt": "Circle it", "kind": "mark", "points": 4})))
          and not attempt(as_user("ben"), scene, (bc, b1, 7, json.dumps({"prompt": "Circle it", "kind": "mark", "points": 0}))))
    check("a sort scene carries its piles and then its cards, and any question scene See after",
          attempt(as_user("ben"), scene, (bc, b1, 8, json.dumps({"prompt": "Keep or cut?", "kind": "sort", "points": 2, "options": ["Keep", "Cut"] + ["card %d" % i for i in range(12)], "see_after": True})))
          and attempt(as_user("ben"), scene, (bc, b1, 9, json.dumps({"prompt": "Which?", "kind": "multi", "options": ["A", "B"], "see_after": False})))
          and not attempt(as_user("ben"), scene, (bc, b1, 10, json.dumps({"prompt": "Keep or cut?", "kind": "sort", "points": 2, "options": ["Keep", "Cut"] + ["card %d" % i for i in range(13)]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 10, json.dumps({"prompt": "Keep or cut?", "kind": "sort", "points": 2, "options": ["Keep", "Cut", "One card"]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 10, json.dumps({"prompt": "Keep or cut?", "kind": "sort", "points": 5, "options": ["A", "B", "C", "D", "E", "x", "y"]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 10, json.dumps({"prompt": "Keep or cut?", "kind": "sort", "options": ["Keep", "Cut", "x", "y"]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 10, json.dumps({"prompt": "Keep or cut?", "kind": "sort", "points": 2, "options": ["K" * 61, "Cut", "x", "y"]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 10, json.dumps({"prompt": "Which?", "kind": "multi", "options": ["A", "B"] + ["c%d" % i for i in range(7)]})))
          and not attempt(as_user("ben"), scene, (bc, b1, 10, json.dumps({"prompt": "Which?", "kind": "multi", "options": ["A", "B"], "see_after": "yes"}))))
    # Board templates (migration 20261204080000): how a board part's board,
    # and each breakout room's, starts.
    kind_scene = "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, %s, %s, 'Board', 5, %s::jsonb) returning id"
    check("a board part and a breakout part keep how their board starts",
          attempt(as_user("ben"), kind_scene, (bc, b1, 20, "design", json.dumps({"board": {"shape": "columns", "labels": ["Keep", "Cut"], "prompt": "Sort these"}})))
          and attempt(as_user("ben"), kind_scene, (bc, b1, 21, "design", json.dumps({"board": {"shape": "timeline", "marks": 12, "labels": ["", "Friday"]}})))
          and attempt(as_user("ben"), kind_scene, (bc, b1, 22, "rooms", json.dumps({"prompt": "Agree on one", "board": {"shape": "parts", "labels": ["a", "b", "c", "d"]}})))
          and attempt(as_user("ben"), kind_scene, (bc, b1, 23, "design", json.dumps({"board": {"shape": "map"}}))))
    check("a board setting outside its rules is refused, and only board and breakout parts take one",
          not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "spiral"}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"labels": ["a"]}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "timeline", "marks": 13}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "timeline", "marks": 1}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "map", "labels": ["a", "b", "c", "d", "e"]}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "map", "labels": ["x" * 61]}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "map", "labels": [3]}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "map", "prompt": "x" * 301}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": {"shape": "map", "color": "red"}})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "design", json.dumps({"board": "columns"})))
          and not attempt(as_user("ben"), kind_scene, (bc, b1, 24, "talk", json.dumps({"board": {"shape": "columns"}}))))
    as_user("ben").execute("delete from public.questions where id = %s", (cohort_q,))
    check("deleting a bank question leaves what was asked from it",
          rows_as("ben", "select question_id, prompt from public.live_checks where id = %s", (k_rank,)) == [(None, "Order these")])
    # Recognition for a skill shown in class (R16, migration
    # 20261005050000): given by a teacher, read only by the student and the
    # cohort's teachers, kept by the student after the cohort finishes.
    give = "insert into public.recognitions (cohort_id, session_id, user_id, skill, skill_key, moment) values (%s, %s, %s, %s, %s, %s) returning id, given_by"
    check("a teacher recognizes a skill a student showed",
          attempt(as_user("ben"), give, (bc, b1, people["bea"], "Tested it the way people use it", "tested-like-people", "Showed it on her own phone")) and last_rows[0][1] == people["ben"])
    rec = last_rows[0][0]
    check("a student cannot recognize a classmate", not attempt(as_user("hana"), give, (bc, b1, people["bea"], "x", None, None)))
    check("a teacher's agent cannot give one", not attempt(as_agent("ben"), give, (bc, b1, people["bea"], "x", None, None)))
    check("someone outside the cohort cannot be recognized in it", not attempt(as_user("ben"), give, (bc, b1, people["dee"], "x", None, None)))
    check("a teacher cannot recognize themselves", not attempt(as_user("ben"), give, (bc, b1, people["ben"], "x", None, None)))
    def recs(name):
        cur = as_user(name); cur.execute("select count(*) from public.recognitions where id = %s", (rec,)); return cur.fetchone()[0]
    check("the student reads it", recs("bea") == 1)
    check("a classmate does not", recs("hana") == 0)
    check("someone outside the cohort does not", recs("dee") == 0)
    check("no one changes it after it is given",
          not attempt(as_user("ben"), "update public.recognitions set skill = 'Other' where id = %s returning id", (rec,)) or last_rows == [])
    attempt(as_user("ben"), give, (bc, b1, people["bea"], "Wrote it in her own voice", "own-voice", None))
    rec2 = last_rows[0][0]
    check("the student can take one back", attempt(as_user("bea"), "delete from public.recognitions where id = %s returning id", (rec2,)) and len(last_rows) == 1)

    # The class channel (R10, R11): reactions, stance, and presence for
    # one cohort, sent by people in it, heard by people in it, and never
    # by an agent or anyone outside.
    def class_send(cur, t, extension="broadcast"):
        cur.execute("select set_config('realtime.topic', %s, false)", (t,))
        return attempt(cur, "insert into realtime.messages (topic, extension, event, payload) values (%s, %s, 'react', '{}')", (t, extension))
    def class_hears(name, t):
        sur = conn.cursor(); sur.execute("reset role")
        sur.execute("insert into realtime.messages (topic, extension, event, payload) values (%s, 'broadcast', 'react', '{}')", (t,))
        cur = as_user(name)
        cur.execute("select set_config('realtime.topic', %s, false)", (t,))
        cur.execute("select count(*) from realtime.messages where topic = %s", (t,))
        return cur.fetchone()[0] > 0
    ct = "class:" + str(bc)
    check("a student sends a reaction on their cohort's class channel", class_send(as_user("bea"), ct))
    check("and is present on it", class_send(as_user("bea"), ct, "presence"))
    check("the teacher sends on it too", class_send(as_user("ben"), ct))
    check("someone outside the cohort cannot send on it", not class_send(as_user("dee"), ct))
    check("an agent cannot send on it, even for a student", not class_send(as_agent("bea"), ct))
    check("a student hears the class channel", class_hears("bea", ct))
    check("someone outside the cohort hears nothing on it", not class_hears("dee", ct))
    check("the public hears nothing on it", not attempt(as_user(None), "select count(*) from realtime.messages where topic = %s", (ct,)) or last_rows == [(0,)])
    check("a channel that is not a cohort's lets no one send", not class_send(as_user("bea"), "class:not-a-cohort"))
    as_user("ben").execute("update public.cohorts set status = 'finished' where id = %s", (bc,))
    su10 = conn.cursor(); su10.execute("reset role")
    su10.execute("select (select count(*) from public.live_checks where cohort_id = %s), (select count(*) from public.questions where id = %s)", (bc, own_q))
    check("the questions asked go when the cohort finishes, and the bank stays", su10.fetchone() == (0, 1))
    su10.execute("select count(*) from public.recognitions where cohort_id = %s", (bc,))
    check("a student's recognition stays after the cohort finishes", su10.fetchone()[0] == 1)

    # Recognitions in the credential (migration 20261006020000): the
    # credential row carries them from the database, follows them until
    # it is signed, and no one writes them by hand.
    issue = ("insert into public.credentials (user_id, cohort_id, issued_by, platforms, platform_links, evidence_repo, app_name, app_url, recognitions) "
             "values (%s, %s, %s, '{web}', '{}', 'bea/tide-clock', 'Tide Clock', 'https://example.org/tides', %s::jsonb) returning id, recognitions")
    check("a credential recorded at the cohort's end carries the student's recognitions, from the database, not from the browser",
          attempt(as_user("ben"), issue, (people["bea"], bc, people["ben"], '[{"skill": "Made up", "by": "Nobody"}]'))
          and last_rows[0][1] == [{"skill": "Tested it the way people use it", "by": "bhwilkoff", "week": 1, "moment": "Showed it on her own phone"}])
    bcred = last_rows[0][0]
    def cred_recs():
        cur = conn.cursor(); cur.execute("reset role")
        cur.execute("select recognitions from public.credentials where id = %s", (bcred,)); return cur.fetchone()[0]
    check("a teacher cannot write a credential's recognitions by hand",
          not attempt(as_user("ben"), "update public.credentials set recognitions = '[]' where id = %s returning id", (bcred,)))
    check("nor can the student",
          not attempt(as_user("bea"), "update public.credentials set recognitions = '[]' where id = %s returning id", (bcred,)) or last_rows == [])
    attempt(as_user("bea"), "delete from public.recognitions where id = %s returning id", (rec,))
    check("one the student removes before it is signed leaves the credential", cred_recs() == [])
    attempt(as_user("ben"), give, (bc, None, people["bea"], "Shared what they learned", "shared-lessons", None))
    late = last_rows[0][0] if last_rows else None
    check("one a teacher gives before it is signed joins it",
          cred_recs() == [{"skill": "Shared what they learned", "by": "bhwilkoff", "week": None, "moment": None}])
    recs_to_sign = "select id, recognitions from public.credential_recognitions_to_sign()"
    check("the signer reads the recognitions of a credential waiting to be signed",
          attempt(as_user("ben"), recs_to_sign) and any(r[0] == bcred and len(r[1]) == 1 for r in last_rows))
    check("no one else does",
          attempt(as_user("bea"), recs_to_sign) and last_rows == [] and attempt(as_user("hana"), recs_to_sign) and last_rows == [])
    bgood = ('{"id": "https://humanshaped.org/credential/?id=%s", "issuer": {"id": "did:web:humanshaped.org"}, '
             '"proof": {"cryptosuite": "eddsa-rdfc-2022", "proofValue": "z1"}}') % bcred
    attempt(as_user("ben"), "select public.attach_signed_credential(%s, %s)", (bcred, bgood))
    attempt(as_user("bea"), "delete from public.recognitions where id = %s returning id", (late,))
    check("once it is signed, its recognitions are what was signed", len(cred_recs()) == 1)

    # Finding a weekly time (migration 20261009010000): a teacher's poll
    # anyone with the link answers without an account; names stay with the
    # poll's teachers, and each answer changes only with its own secret.
    mk = ("insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes, cohort_id) "
          "values ('When (delete me)', 'America/Denver', '{1,3}', 1020, 1200, 60, %s) returning id, token")
    check("someone who is not a teacher cannot make a time poll", not attempt(as_user("cal"), mk, (None,)))
    check("a teacher cannot make one for a cohort they do not teach", not attempt(as_user("ben"), mk, (kc,)))
    check("nor can a teacher's agent", not attempt(as_agent("ben"), mk, (None,)))
    check("a teacher makes a time poll for their cohort", attempt(as_user("ben"), mk, (bc,)))
    tp, tok = last_rows[0]
    check("its link is 32 random characters", len(tok) == 32)
    anon = lambda: as_user(None)
    check("signed out, the table itself shows nothing",
          attempt(anon(), "select id from public.time_polls") and last_rows == [])
    check("no one reads a poll without its link",
          attempt(anon(), "select public.time_poll(%s)", (tok[:-1] + ("0" if tok[-1] != "0" else "1"),)) and last_rows == [(None,)])
    check("signed out, the link reads the poll and its teacher",
          attempt(anon(), "select public.time_poll(%s)", (tok,)) and last_rows[0][0]["teacher"] == "bhwilkoff" and last_rows[0][0]["days"] == [1, 3])
    ans = "select public.answer_time_poll(%s, %s, %s::int[], %s::int[], %s, null, %s, %s)"
    check("a time the poll does not offer is refused (Tuesday)",
          not attempt(anon(), ans, (tok, "Ivy", "{3900}", "{}", None, None, None)))
    check("as is one off the step (5:30 PM)",
          not attempt(anon(), ans, (tok, "Ivy", "{2490}", "{}", None, None, None)))
    check("and one past the window (9 PM)",
          not attempt(anon(), ans, (tok, "Ivy", "{2700}", "{}", None, None, None)))
    check("an answer needs a name", not attempt(anon(), ans, (tok, "  ", "{2460}", "{}", None, None, None)))
    check("signed out, a person answers with Monday 6 PM and, if need be, Wednesday 7 PM",
          attempt(anon(), ans, (tok, "Ivy (delete me)", "{2460,2520}", "{5460,2520}", "ivy@example.org", None, None)))
    ivy = last_rows[0][0]
    check("and gets back an id and a secret", set(ivy) == {"id", "secret"})
    check("a time can only be one of works or if need be",
          attempt(anon(), "select public.my_time_poll_answer(%s, %s, %s)", (tok, ivy["id"], ivy["secret"]))
          and last_rows[0][0]["works"] == [2460, 2520] and last_rows[0][0]["if_need_be"] == [5460])
    attempt(anon(), ans, (tok, "Jo", "{2460}", "{2520}", None, None, None))
    jo = last_rows[0][0]
    check("someone who answered sees counts, not names",
          attempt(anon(), "select public.my_time_poll_answer(%s, %s, %s)", (tok, jo["id"], jo["secret"]))
          and last_rows[0][0]["tally"] == {"answers": 2, "works": {"2460": 2, "2520": 1}, "if_need_be": {"2520": 1, "5460": 1}}
          and "Ivy" not in json.dumps(last_rows[0][0]["tally"]))
    check("no one reads an answer without its secret",
          attempt(anon(), "select public.my_time_poll_answer(%s, %s, %s)", (tok, ivy["id"], jo["secret"])) and last_rows == [(None,)])
    check("no one changes an answer without its secret",
          not attempt(anon(), ans, (tok, "Not Ivy", "{2460}", "{}", None, ivy["id"], jo["secret"])))
    check("the answerer changes their own with it",
          attempt(anon(), ans, (tok, "Ivy (delete me)", "{5460}", "{}", None, ivy["id"], ivy["secret"])) and last_rows[0][0] == ivy)
    check("no one writes an answer to the table directly",
          not attempt(anon(), "insert into public.time_poll_answers (poll_id, name) values (%s, 'x') returning id", (tp,))
          and not attempt(as_user("cal"), "insert into public.time_poll_answers (poll_id, name) values (%s, 'x') returning id", (tp,)))
    check("an agent cannot answer for a person", not attempt(as_agent("bea"), ans, (tok, "Bea", "{2460}", "{}", None, None, None)))
    check("signed out, the answers table shows nothing",
          attempt(anon(), "select name from public.time_poll_answers") and last_rows == [])
    check("a signed-in person who is not its teacher sees no names",
          attempt(as_user("cal"), "select name from public.time_poll_answers") and last_rows == []
          and attempt(as_user("cal"), "select id from public.time_polls where id = %s", (tp,)) and last_rows == [])
    check("a co-teacher of its cohort sees its answers too",
          attempt(as_user("kofi"), "select name from public.time_poll_answers where poll_id = %s", (tp,)) and len(last_rows) == 2)
    check("the poll's teacher sees names and addresses",
          attempt(as_user("ben"), "select name, contact from public.time_poll_answers where poll_id = %s order by name", (tp,))
          and last_rows == [("Ivy (delete me)", None), ("Jo", None)])
    check("nobody reads an answer's secret, not even the teacher",
          not attempt(as_user("ben"), "select secret from private.time_poll_secrets"))
    # Parts of the day (migration 20261009020000): a poll offers any set
    # of start times, and only those can be answered.
    attempt(as_user("ben"), "insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes, minutes) "
            "values ('Mornings or evenings (delete me)', 'America/Denver', '{2}', 480, 1020, 30, '{480,510,1020}') returning token")
    ptok = last_rows[0][0]
    check("signed out, a poll's parts of the day come with it",
          attempt(as_user(None), "select public.time_poll(%s)", (ptok,)) and last_rows[0][0]["minutes"] == [480, 510, 1020])
    check("a time in one of its parts of the day is taken (Tuesday 5 PM)",
          attempt(as_user(None), ans, (ptok, "Mo", "{3900}", "{}", None, None, None)))
    check("a time between its parts of the day is refused (Tuesday 9 AM)",
          not attempt(as_user(None), ans, (ptok, "Mo", "{3420}", "{}", None, None, None)))
    # The teacher's own name and times (migration 20261009030000).
    host = "select public.set_host_times(%s, %s::int[], %s::int[])"
    check("someone who is not its teacher cannot set the teacher's times",
          not attempt(as_user("cal"), host, (tp, "{2460}", "{}")))
    check("nor can the teacher's agent", not attempt(as_agent("ben"), host, (tp, "{2460}", "{}")))
    check("nor can anyone signed out", not attempt(as_user(None), host, (tp, "{2460}", "{}")))
    check("the teacher's times must be the poll's times", not attempt(as_user("ben"), host, (tp, "{3900}", "{}")))
    check("the poll's teacher sets their own times",
          attempt(as_user("ben"), host, (tp, "{2460,2520}", "{5460}")))
    attempt(as_user("ben"), host, (tp, "{2460}", "{5460}"))
    check("setting them again changes the one answer rather than adding one",
          attempt(as_user("ben"), "select works, if_need_be, name from public.time_poll_answers where poll_id = %s and host", (tp,))
          and last_rows == [([2460], [5460], "bhwilkoff")])
    check("a co-teacher of the cohort can set them too", attempt(as_user("kofi"), host, (tp, "{2460}", "{5460}")))
    attempt(as_user("ben"), "update public.time_polls set host_name = 'Ben Wilkoff' where id = %s returning id", (tp,))
    check("signed out, the link shows the teacher's chosen name and their times",
          attempt(as_user(None), "select public.time_poll(%s)", (tok,))
          and last_rows[0][0]["teacher"] == "Ben Wilkoff" and last_rows[0][0]["host_works"] == [2460]
          and last_rows[0][0]["host_if_need_be"] == [5460])
    check("renaming the poll renames the teacher's answer",
          attempt(as_user("ben"), "select name from public.time_poll_answers where poll_id = %s and host", (tp,))
          and last_rows == [("Ben Wilkoff",)])
    check("the teacher's times count with everyone's",
          attempt(as_user(None), "select public.my_time_poll_answer(%s, %s, %s)", (tok, jo["id"], jo["secret"]))
          and last_rows[0][0]["tally"]["works"]["2460"] == 2)
    check("no one can use the public way to change the teacher's answer",
          attempt(as_user("ben"), "select id from public.time_poll_answers where poll_id = %s and host", (tp,))
          and not attempt(as_user(None), ans, (tok, "Not Ben", "{2460}", "{}", None, last_rows[0][0], jo["secret"])))
    check("clearing every time removes the teacher's answer",
          attempt(as_user("ben"), host, (tp, "{}", "{}"))
          and attempt(as_user("ben"), "select count(*) from public.time_poll_answers where poll_id = %s and host", (tp,))
          and last_rows == [(0,)])
    attempt(as_user("ben"), host, (tp, "{2460}", "{}"))
    check("a poll keeps its link",
          not attempt(as_user("ben"), "update public.time_polls set token = repeat('a', 32) where id = %s returning id", (tp,)))
    check("someone who is not its teacher cannot close it",
          attempt(as_user("cal"), "update public.time_polls set open = false where id = %s returning id", (tp,)) and last_rows == [])
    check("its teacher closes it", attempt(as_user("ben"), "update public.time_polls set open = false where id = %s returning id", (tp,)) and len(last_rows) == 1)
    check("a closed poll takes no new answers", not attempt(anon(), ans, (tok, "Late", "{2460}", "{}", None, None, None)))
    # A poll becomes a cohort (migration 20261021010000): the teacher
    # chooses the time and the people; the people join themselves.
    conv = "select public.time_poll_to_cohort(%s, %s, %s::uuid[], %s, %s, %s, 5, %s, null)"
    check("someone who is not its teacher cannot make a cohort from it",
          not attempt(as_user("cal"), conv, (tp, 2460, [jo["id"]], "Mondays (delete me)", "mondays-delete-me", None, "open")))
    check("nor can the teacher's agent",
          not attempt(as_agent("ben"), conv, (tp, 2460, [jo["id"]], "Mondays (delete me)", "mondays-delete-me", None, "open")))
    check("the time must be one the poll offers",
          not attempt(as_user("ben"), conv, (tp, 3900, [jo["id"]], None, None, None, "open")))
    check("a poll for a cohort sets that cohort's weekly time",
          attempt(as_user("ben"), conv, (tp, 2460, [jo["id"], ivy["id"]], None, None, "2027-01-04", "open"))
          and last_rows[0][0]["id"] == bc
          and attempt(as_user("ben"), "select session_weekday, session_time::text, time_zone, starts_on::text from public.cohorts where id = %s", (bc,))
          and last_rows == [(1, "17:00:00", "America/Denver", "2027-01-04")])
    check("the person invited sees the cohort with their own answer",
          attempt(anon(), "select public.my_time_poll_answer(%s, %s, %s)", (tok, jo["id"], jo["secret"]))
          and last_rows[0][0]["cohort"]["session_weekday"] == 1 and last_rows[0][0]["cohort"]["slug"])
    attempt(as_user("ben"), conv, (tp, 2460, [ivy["id"]], None, None, None, "open"))
    check("someone not invited sees no cohort",
          attempt(anon(), "select public.my_time_poll_answer(%s, %s, %s)", (tok, jo["id"], jo["secret"]))
          and last_rows[0][0]["cohort"] is None)
    check("the poll closes once it is a cohort",
          attempt(as_user("ben"), "select open from public.time_polls where id = %s", (tp,)) and last_rows == [(False,)])
    attempt(as_user("ben"), "insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes) "
            "values ('Thursdays (delete me)', 'America/New_York', '{4}', 1080, 1200, 60) returning id, token")
    np, ntok = last_rows[0]
    attempt(anon(), ans, (ntok, "Lu", "{6840}", "{}", "lu@example.org", None, None))
    lu = last_rows[0][0]
    check("another teacher cannot make a cohort from someone else's poll",
          not attempt(as_user("kofi"), conv, (np, 6840, [lu["id"]], "Not mine (delete me)", "not-mine-delete-me", None, "open")))
    check("a poll for no cohort yet makes a new one at the chosen time",
          attempt(as_user("ben"), conv, (np, 6840, [lu["id"]], "Thursday evenings (delete me)", "thursday-evenings-delete-me", "2027-01-07", "open"))
          and last_rows[0][0]["slug"] == "thursday-evenings-delete-me")
    newc = last_rows[0][0]["id"]
    check("its maker teaches it",
          attempt(as_user("ben"), "select title, status::text, session_weekday, session_time::text, time_zone from public.cohorts c "
                  "join public.cohort_teachers t on t.cohort_id = c.id and t.user_id = %s where c.id = %s", (people["ben"], newc))
          and last_rows == [("Thursday evenings (delete me)", "open", 4, "18:00:00", "America/New_York")])
    check("and the poll now belongs to it", attempt(as_user("ben"), "select cohort_id::text from public.time_polls where id = %s", (np,)) and last_rows == [(newc,)])
    check("no one is enrolled for the people invited",
          attempt(as_user("ben"), "select count(*) from public.enrollments where cohort_id = %s", (newc,)) and last_rows == [(0,)])
    check("nor can the teacher set the time of a cohort they do not teach",
          not attempt(as_user("ben"), "select public.time_poll_to_cohort(%s, %s, '{}'::uuid[], null, null, null, 5, 'open', %s)", (np, 6840, kc)))
    attempt(as_user("ben"), "insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes) "
            "values ('Fridays (delete me)', 'America/New_York', '{5}', 1080, 1200, 60) returning id")
    check("a new cohort cannot start as running",
          not attempt(as_user("ben"), "select public.time_poll_to_cohort(%s, 8280, '{}'::uuid[], 'X', 'x-delete-me', null, 5, 'running', null)",
                      (last_rows[0][0],)))
    attempt(as_user("ben"), "delete from public.time_polls where id = %s returning id", (np,))
    attempt(as_user("ben"), "delete from public.cohorts where id = %s returning id", (newc,))

    check("someone takes back their answer with its secret",
          attempt(anon(), "select public.withdraw_time_poll_answer(%s, %s, %s)", (tok, jo["id"], jo["secret"])) and last_rows == [(True,)])
    check("its teacher removes an answer",
          attempt(as_user("ben"), "delete from public.time_poll_answers where id = %s returning id", (ivy["id"],)) and len(last_rows) == 1)
    check("its teacher deletes the poll",
          attempt(as_user("ben"), "delete from public.time_polls where id = %s returning id", (tp,)) and len(last_rows) == 1)

    # Exchanges (migration 20261011010000): threads of videos kept in each
    # maker's Drive; a cohort's are for the cohort, others for anyone with
    # the link, and replying needs an account.
    for name, app_meta, user_meta in [
        ("xan", '{"provider": "github"}', '{"user_name": "xan", "provider_id": "777001"}'),
        ("yara", '{"provider": "google"}', '{"full_name": "Yara Quill", "email": "yara@example.org", "picture": "https://example.org/y.png"}'),
    ]:
        uid = str(uuid.uuid4())
        su.execute("reset role")
        su.execute("insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values (%s, %s, %s, %s)",
                   (uid, name + "@example.org", app_meta, user_meta))
        people[name] = uid
    mkx = "select public.start_exchange(%s, %s, %s, %s, %s, %s, %s)"
    check("signed out, no one starts an exchange", not attempt(as_user(None), mkx, ("Hi", None, "xanopening0001", "video/mp4", "camera", 20, None)))
    check("an agent cannot start one", not attempt(as_agent("xan"), mkx, ("Hi", None, "xanopening0001", "video/mp4", "camera", 20, None)))
    check("an exchange cannot start without its opening video", not attempt(as_user("xan"), mkx, ("Hi", None, None, None, None, None, None)))
    check("nor without a name", not attempt(as_user("xan"), mkx, ("  ", None, "xanopening0001", "video/mp4", "camera", 20, None)))
    check("anyone signed in starts an open exchange with a video",
          attempt(as_user("xan"), mkx, ("Open hello (delete me)", None, "xanopening0001", "video/mp4", "upload", 20, "Say hello")))
    xo = last_rows[0][0]
    check("someone outside a cohort cannot start an exchange inside it",
          not attempt(as_user("xan"), mkx, ("In", bc, "xanopening0002", "video/mp4", "camera", 20, None)))
    check("a teacher starts one inside their cohort",
          attempt(as_user("ben"), mkx, ("Week 2 check-in (delete me)", bc, "benopening0001", "video/mp4", "camera", 30, None)))
    xc = last_rows[0][0]
    see = "select public.exchange(%s)"
    check("signed out, an open exchange reads by its link",
          attempt(as_user(None), see, (xo,)) and last_rows[0][0]["title"] == "Open hello (delete me)" and last_rows[0][0]["can_reply"] is False)
    check("no link, no exchange", attempt(as_user(None), see, ("0" * 32,)) and last_rows == [(None,)])
    check("signed out, a cohort's exchange says only that it is private",
          attempt(as_user(None), see, (xc,)) and last_rows[0][0] == {"private": True, "members": False})
    check("so does it for someone signed in outside the cohort",
          attempt(as_user("xan"), see, (xc,)) and last_rows[0][0] == {"private": True, "members": False})
    check("a co-teacher of the cohort sees it", attempt(as_user("kofi"), see, (xc,)) and last_rows[0][0]["title"] == "Week 2 check-in (delete me)")
    post = "select public.add_exchange_post(%s, %s, %s, %s, %s, %s, %s)"
    check("signed out, no one posts", not attempt(as_user(None), post, (xo, "abcdefghij123", "video/mp4", "camera", 30, None, None)))
    check("an agent cannot post", not attempt(as_agent("yara"), post, (xo, "abcdefghij123", "video/mp4", "camera", 30, None, None)))
    check("a Drive id must look like one", not attempt(as_user("yara"), post, (xo, "../../etc", "video/mp4", "camera", 30, None, None)))
    check("anyone signed in replies to an open exchange",
          attempt(as_user("xan"), post, (xo, "calfirstvideo01", "video/mp4", "camera", 42, "Hello all", None)))
    first = last_rows[0][0]
    check("and replies to a video in it",
          attempt(as_user("yara"), post, (xo, "deereplyvideo01", "video/webm", "screen", 61, None, first)))
    deep = last_rows[0][0]
    check("a reply must answer a video in the same exchange",
          not attempt(as_user("ben"), post, (xc, "benvideo000001", "video/mp4", "camera", 10, None, first)))
    check("someone outside the cohort cannot post in its exchange",
          not attempt(as_user("xan"), post, (xc, "calvideo000001", "video/mp4", "camera", 10, None, None)))
    # Posted in one transaction, the three share a time; real posts never do.
    su.execute("reset role")
    su.execute("update public.exchange_posts set created_at = created_at + make_interval(secs => case drive_file_id when 'xanopening0001' then 0 when 'calfirstvideo01' then 1 else 2 end) where drive_file_id in ('xanopening0001', 'calfirstvideo01', 'deereplyvideo01')")
    check("the exchange reads back its videos in order, with names, never emails",
          attempt(as_user(None), see, (xo,)) and [p["drive_file_id"] for p in last_rows[0][0]["posts"]] == ["xanopening0001", "calfirstvideo01", "deereplyvideo01"]
          and last_rows[0][0]["posts"][0]["note"] == "Say hello" and last_rows[0][0]["posts"][2]["reply_to"] == str(first) and "@" not in json.dumps(last_rows[0][0]))
    check("signed out, the tables themselves show nothing",
          attempt(as_user(None), "select id from public.exchanges") and last_rows == []
          and attempt(as_user(None), "select id from public.exchange_posts") and last_rows == [])
    check("signed in, no one reads another's exchanges from the table",
          attempt(as_user("yara"), "select id from public.exchanges") and last_rows == []
          and attempt(as_user("yara"), "select id from public.exchange_posts") and last_rows == [])
    sx = conn.cursor(); sx.execute("reset role"); sx.execute("select id from public.exchanges where token = %s", (xo,)); xo_id = sx.fetchone()[0]
    check("no one writes a video to the table directly",
          not attempt(as_user("yara"), "insert into public.exchange_posts (exchange_id, drive_file_id) values (%s, 'zzzzzzzzzzzz') returning id", (xo_id,)))
    check("someone who made one or replied finds it among their exchanges",
          attempt(as_user("yara"), "select token, made, mine from public.my_exchanges()") and last_rows == [(xo, False, 1)]
          and attempt(as_user("xan"), "select token, made from public.my_exchanges()") and (xo, True) in last_rows)
    check("a cohort's exchanges list for its people only",
          attempt(as_user("kofi"), "select token from public.cohort_exchanges(%s)", (bc,)) and last_rows == [(xc,)]
          and attempt(as_user("xan"), "select token from public.cohort_exchanges(%s)", (bc,)) and last_rows == [])
    check("someone else cannot remove a video", not attempt(as_user("yara"), "select public.remove_exchange_post(%s)", (first,)))
    check("the exchange's maker can", attempt(as_user("xan"), "select public.remove_exchange_post(%s)", (deep,)) and last_rows == [(True,)])
    check("another person cannot close the exchange",
          attempt(as_user("yara"), "update public.exchanges set replies_open = false where token = %s returning id", (xo,)) and last_rows == [])
    check("its maker closes replies", attempt(as_user("xan"), "update public.exchanges set replies_open = false where token = %s returning id", (xo,)) and len(last_rows) == 1)
    check("then no one else can reply", not attempt(as_user("yara"), post, (xo, "deelatevideo01", "video/mp4", "camera", 5, None, None)))
    check("but its maker still can", attempt(as_user("xan"), post, (xo, "callatevideo01", "video/mp4", "camera", 5, None, None)))
    check("an exchange keeps its link", not attempt(as_user("xan"), "update public.exchanges set token = repeat('b', 32) where token = %s returning id", (xo,)))
    # Exchanges for Human Shaped members (migration 20261012020000).
    for name, status in [("zed", "enrolled"), ("wren", "left")]:
        uid = str(uuid.uuid4())
        su.execute("reset role")
        su.execute("insert into auth.users (id, email, raw_user_meta_data) values (%s, %s, %s)",
                   (uid, name + "@example.org", json.dumps({"user_name": name})))
        people[name] = uid
        su.execute("insert into public.enrollments (cohort_id, user_id, status) values (%s, %s, %s)", (bc, uid, status))
    member = "select public.am_i_a_member()"
    check("a hub teacher is a member", attempt(as_user("ben"), member) and last_rows == [(True,)])
    check("someone in a cohort is a member", attempt(as_user("zed"), member) and last_rows == [(True,)])
    check("someone who left their cohort is not", attempt(as_user("wren"), member) and last_rows == [(False,)])
    check("nor is someone never in a cohort", attempt(as_user("xan"), member) and last_rows == [(False,)])
    check("signed out, no one is", not attempt(as_user(None), member) or last_rows == [(False,)])
    mkm = "select public.start_exchange(%s, %s, %s, %s, %s, %s, %s, %s)"
    check("someone who is not a member cannot start a members' exchange",
          not attempt(as_user("xan"), mkm, ("Members (delete me)", None, "xanmembers0001", "video/mp4", "camera", 9, None, True)))
    check("an exchange is not for a cohort and for members at once",
          not attempt(as_user("ben"), mkm, ("Both (delete me)", bc, "benmembers0001", "video/mp4", "camera", 9, None, True)))
    check("a member starts one for members",
          attempt(as_user("zed"), mkm, ("For members (delete me)", None, "zedmembers0001", "video/mp4", "camera", 9, None, True)))
    xm = last_rows[0][0]
    check("signed out, a members' exchange says only that it is for members",
          attempt(as_user(None), see, (xm,)) and last_rows[0][0] == {"private": True, "members": True})
    check("so does it for someone who left their cohort",
          attempt(as_user("wren"), see, (xm,)) and last_rows[0][0] == {"private": True, "members": True})
    check("another member watches it", attempt(as_user("kofi"), see, (xm,)) and last_rows[0][0]["members"] is True)
    check("and adds a video", attempt(as_user("kofi"), post, (xm, "kofimembers001", "video/mp4", "camera", 9, None, None)))
    check("someone who is not a member cannot add one",
          not attempt(as_user("xan"), post, (xm, "xanmembers0002", "video/mp4", "camera", 9, None, None)))
    su.execute("reset role")
    su.execute("insert into public.github_access (cohort_id, user_id, state) values (%s, %s, 'member')", (bc, people["yara"]))
    check("someone the cohort-access function put on a team is a member",
          attempt(as_user("yara"), see, (xm,)) and last_rows[0][0]["title"] == "For members (delete me)")
    check("its maker finds it among their exchanges, marked for members",
          attempt(as_user("zed"), "select token, for_members from public.my_exchanges()") and last_rows == [(xm, True)])
    check("a members' exchange stays one",
          not attempt(as_user("zed"), "update public.exchanges set members_only = false where token = %s returning id", (xm,)))
    # Reactions to exchange videos (migration 20261012030000).
    react = "select public.react_to_exchange_post(%s, %s, %s)"
    check("signed out, no one reacts", not attempt(as_user(None), react, (first, "ponder", True)))
    check("an agent cannot react", not attempt(as_agent("yara"), react, (first, "ponder", True)))
    check("only the eight reactions", not attempt(as_user("yara"), react, (first, "thumbsup", True)))
    check("anyone signed in reacts to a video they can see, even after replies close",
          attempt(as_user("yara"), react, (first, "ponder", True)) and last_rows[0][0] == [{"r": "ponder", "names": ["Yara Quill"], "mine": True}])
    check("reacting twice the same way counts once",
          attempt(as_user("yara"), react, (first, "ponder", True)) and last_rows[0][0][0]["names"] == ["Yara Quill"])
    attempt(as_user("xan"), react, (first, "ponder", True))
    check("reactions come in the add-on's order, with who sent them, earliest first",
          attempt(as_user("xan"), react, (first, "love", True))
          and last_rows[0][0] == [{"r": "love", "names": ["xan"], "mine": True}, {"r": "ponder", "names": ["Yara Quill", "xan"], "mine": True}])
    check("the exchange shows them to anyone who can watch it",
          attempt(as_user(None), see, (xo,)) and [x["r"] for x in [p for p in last_rows[0][0]["posts"] if p["id"] == str(first)][0]["reactions"]] == ["love", "ponder"]
          and [p for p in last_rows[0][0]["posts"] if p["id"] == str(first)][0]["reactions"][1]["mine"] is False and last_rows[0][0]["can_react"] is False)
    check("a person takes their reaction back",
          attempt(as_user("yara"), react, (first, "ponder", False)) and last_rows[0][0][1]["names"] == ["xan"])
    sx.execute("reset role")
    sx.execute("select p.id from public.exchange_posts p join public.exchanges e on e.id = p.exchange_id where e.token = %s limit 1", (xm,))
    xm_post = sx.fetchone()[0]
    check("someone who cannot see an exchange cannot react in it", not attempt(as_user("wren"), react, (xm_post, "clap", True)))
    check("a member can", attempt(as_user("kofi"), react, (xm_post, "clap", True)))
    check("no one reads reactions from the table directly",
          not attempt(as_user("yara"), "select * from public.exchange_reactions") or last_rows == [])
    check("nor writes one there",
          not attempt(as_user("yara"), "insert into public.exchange_reactions (post_id, user_id, reaction) values (%s, %s, 'clap')", (first, people["yara"])))
    # Exchanges in the once-a-day email (migration 20261012040000).
    attempt(as_user("zed"), "insert into public.reach_choices (user_id, email, notices) values (%s, 'zed@example.org', true)", (people["zed"],))
    attempt(as_user("kofi"), "insert into public.reach_choices (user_id, email, notices) values (%s, 'kofi@example.org', true)", (people["kofi"],))
    sv = as_server(); sv.execute("reset role")
    sv.execute("update public.reach_choices set notified_at = now() - interval '2 days' where user_id in (%s, %s)", (people["zed"], people["kofi"]))
    sv.execute("select p.id from public.exchange_posts p join public.profiles a on a.id = p.author_id where p.drive_file_id = 'kofimembers001'")
    kofi_post = sv.fetchone()[0]
    sv.execute("update public.exchange_posts set created_at = now() - interval '3 days' where exchange_id = (select id from public.exchanges where token = %s)", (xm,))
    check("someone else answers kofi's video in zed's members' exchange",
          attempt(as_user("yara"), post, (xm, "yaraanswer0001", "video/mp4", "camera", 12, None, kofi_post)))
    sv = as_server()
    sv.execute("select user_id, notes, answers, exchange_videos, exchange_answers from public.notice_digest() where user_id in (%s, %s)", (people["zed"], people["kofi"]))
    got = {str(r[0]): tuple(r[1:]) for r in sv.fetchall()}
    check("the exchange's maker is told one new video came in, and nothing older",
          got.get(people["zed"]) == (0, 0, 1, 0))
    check("the person answered is told someone answered their video, and not twice as a new video",
          got.get(people["kofi"]) == (0, 0, 0, 1))
    sv.execute("select public.mark_notified(array[%s, %s]::uuid[])", (people["zed"], people["kofi"]))
    sv.execute("select count(*) from public.notice_digest() where user_id in (%s, %s)", (people["zed"], people["kofi"]))
    check("once emailed, the same videos are not counted again", sv.fetchone()[0] == 0)
    sv.execute("reset role")
    sv.execute("update public.reach_choices set notified_at = now() - interval '2 days' where user_id = %s", (people["zed"],))
    sv.execute("update public.exchange_posts set created_at = now() - interval '3 days' where drive_file_id = 'yaraanswer0001'")
    attempt(as_user("zed"), post, (xm, "zedownvideo001", "video/mp4", "camera", 5, None, None))
    sv = as_server()
    sv.execute("select count(*) from public.notice_digest() where user_id = %s", (people["zed"],))
    check("a person's own new video is never news to them", sv.fetchone()[0] == 0)
    sv.execute("reset role")
    check("its maker deletes it, and its videos go with it",
          attempt(as_user("xan"), "delete from public.exchanges where token = %s returning id", (xo,)) and len(last_rows) == 1
          and attempt(as_user(None), see, (xo,)) and last_rows == [(None,)])

    # Running the hub (migration 20261021020000): an admin changes anyone's
    # hub-wide rights through admin_set_right, every change is logged, no
    # one removes their own admin right, and the hub keeps one admin.
    su.execute("reset role")
    su.execute("update public.teachers set can_admin = (user_id = %s)", (people["ben"],))
    setr = "select public.admin_set_right(%s, %s, %s, %s)"
    check("someone who is not an admin cannot see everyone",
          not attempt(as_user("kofi"), "select * from public.admin_people(null)"))
    check("nor change a right", not attempt(as_user("kofi"), setr, (people["xan"], "teacher", True, None)))
    check("nor can an admin's agent", not attempt(as_agent("ben"), setr, (people["xan"], "teacher", True, None)))
    check("nor can anyone signed out", not attempt(as_user(None), setr, (people["xan"], "teacher", True, None)))
    check("no one writes to the log directly",
          not attempt(as_user("ben"), "insert into public.role_changes (subject, \"right\", before, after) values (%s, 'teacher', false, true)", (people["xan"],)))
    check("an admin finds people by name",
          attempt(as_user("ben"), "select github_login, teacher from public.admin_people('xa')") and ("xan", False) in last_rows)
    check("an admin makes someone a teacher",
          attempt(as_user("ben"), setr, (people["xan"], "teacher", True, "Testing (delete me)"))
          and last_rows[0][0]["teacher"] is True)
    check("granting signing to someone who does not teach makes them a teacher too",
          attempt(as_user("ben"), setr, (people["yara"], "can_sign", True, None))
          and last_rows[0][0]["teacher"] is True and last_rows[0][0]["can_sign"] is True)
    check("and both changes are in the log, with who made them",
          attempt(as_user("ben"), "select \"right\", before, after, actor::text from public.role_changes where subject = %s order by id", (people["yara"],))
          and last_rows == [("teacher", False, True, people["ben"]), ("can_sign", False, True, people["ben"])])
    check("a person reads the changes to their own rights",
          attempt(as_user("yara"), "select count(*) from public.role_changes where subject = %s", (people["yara"],)) and last_rows == [(2,)])
    check("but not anyone else's",
          attempt(as_user("yara"), "select count(*) from public.role_changes where subject = %s", (people["xan"],)) and last_rows == [(0,)])
    check("setting a right it already has changes nothing and logs nothing",
          attempt(as_user("ben"), setr, (people["yara"], "can_sign", True, None))
          and attempt(as_user("ben"), "select count(*) from public.role_changes where subject = %s", (people["yara"],)) and last_rows == [(2,)])
    check("an admin cannot take away their own admin right",
          not attempt(as_user("ben"), setr, (people["ben"], "can_admin", False, None)) and "your own admin right" in last_reason[0])
    check("nor their own teaching, which would take it too",
          not attempt(as_user("ben"), setr, (people["ben"], "teacher", False, None)) and "your own admin right" in last_reason[0])
    check("an admin makes another admin", attempt(as_user("ben"), setr, (people["xan"], "can_admin", True, None)))
    check("who can then take the first admin's right away",
          attempt(as_user("xan"), setr, (people["ben"], "can_admin", False, None)) and last_rows[0][0]["can_admin"] is False)
    check("and the last admin cannot give theirs up",
          not attempt(as_user("xan"), "select public.admin_set_right(%s, 'can_admin', false, null)", (people["xan"],))
          and ("at least one admin" in last_reason[0] or "your own admin right" in last_reason[0]))
    attempt(as_user("xan"), setr, (people["ben"], "can_admin", True, None))
    check("taking away teaching takes signing with it, and logs each",
          attempt(as_user("ben"), setr, (people["yara"], "teacher", False, None))
          and last_rows[0][0]["teacher"] is False and last_rows[0][0]["can_sign"] is False
          and attempt(as_user("ben"), "select \"right\", after from public.role_changes where subject = %s order by id desc limit 2", (people["yara"],))
          and sorted(last_rows) == [("can_sign", False), ("teacher", False)])
    check("an admin reads the whole log", attempt(as_user("ben"), "select jsonb_array_length(public.admin_changes(50))") and last_rows[0][0] >= 6)
    check("no one else does", not attempt(as_user("kofi"), "select public.admin_changes(50)"))
    check("there is no such right as owner", not attempt(as_user("ben"), setr, (people["xan"], "owner", True, None)))
    attempt(as_user("ben"), setr, (people["xan"], "can_admin", False, None))
    attempt(as_user("ben"), setr, (people["xan"], "teacher", False, None))

    # Repository roles (migration 20261022020000): a leader of the cohort
    # chooses what each learner may do in its repository; a leader always
    # maintains. bea is a learner in Ben's cohort; dee is outside it.
    attempt(as_user("ben"), "insert into public.cohorts (slug, title, created_by, status) values ('repo-roles', 'Repo roles', %s, 'open') returning id", (people["ben"],))
    rc = last_rows[0][0]
    su.execute("reset role")
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (rc, people["bea"]))
    setrole = "select public.set_repo_role(%s, %s, %s)"
    check("a leader limits a learner to reading the repository",
          attempt(as_user("ben"), setrole, (rc, people["bea"], "read")) and last_rows == [("read",)])
    check("and the choice says who made it",
          attempt(as_user("ben"), "select role::text, set_by::text from public.repo_roles where cohort_id = %s", (rc,)) and last_rows == [("read", people["ben"])])
    check("choosing again replaces the choice",
          attempt(as_user("ben"), setrole, (rc, people["bea"], "triage"))
          and attempt(as_user("ben"), "select count(*) from public.repo_roles where cohort_id = %s", (rc,)) and last_rows == [(1,)])
    check("the learner reads their own role", attempt(as_user("bea"), "select role::text from public.repo_roles where cohort_id = %s", (rc,)) and last_rows == [("triage",)])
    check("a learner cannot choose their own role", not attempt(as_user("bea"), setrole, (rc, people["bea"], "maintain")))
    check("nor write the table directly",
          not attempt(as_user("bea"), "insert into public.repo_roles (cohort_id, user_id, role, set_by) values (%s, %s, 'maintain', %s)", (rc, people["bea"], people["bea"])))
    check("someone outside the cohort sees no roles", attempt(as_user("dee"), "select count(*) from public.repo_roles") and last_rows == [(0,)])
    check("a leader's role is not chosen: they always maintain",
          not attempt(as_user("ben"), setrole, (rc, people["ben"], "read")) and "always maintains" in last_reason[0])
    check("only people in the cohort get a role", not attempt(as_user("ben"), setrole, (rc, people["dee"], "write")))
    check("an agent cannot change a role", not attempt(as_agent("ben"), setrole, (rc, people["bea"], "write")))
    check("there is no admin role to give", not attempt(as_user("ben"), setrole, (rc, people["bea"], "admin")))

    # Session calendars and invitations (migration 20261023010000). Lu
    # answers a poll with an address and is invited to the cohort made
    # from it; dee follows Lu's link and joins.
    attempt(as_user("ben"), "insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes) "
            "values ('Saturdays (delete me)', 'America/New_York', '{6}', 600, 720, 60) returning id, token")
    sp, stok = last_rows[0]
    attempt(anon(), ans, (stok, "Lu", "{9240}", "{}", " Lu@Example.org ", None, None))
    slu = last_rows[0][0]
    attempt(as_user("ben"), conv, (sp, 9240, [slu["id"]], "Saturday mornings (delete me)", "saturday-mornings-delete-me", "2027-01-09", "open"))
    newc = last_rows[0][0]["id"]
    su.execute("reset role")
    # New cohorts default to the leader's calendar; these tests are of meet@'s.
    su.execute("update public.cohorts set calendar_by = 'meet' where id = %s", (newc,))
    su.execute("update auth.users set email = 'ben@example.org' where id = %s", (people["ben"],))
    su.execute("update auth.users set email = 'dee-signin@example.org' where id = %s", (people["dee"],))
    check("no one signed in can read the invitations to send", not attempt(as_user("ben"), "select * from public.invitation_work()"))
    sv = as_server(); sv.execute("select count(*) from public.invitation_work() where slug = 'saturday-mornings-delete-me'")
    check("no invitation goes out before the cohort has a session to name", sv.fetchall() == [(0,)])
    su.execute("reset role")
    su.execute("insert into public.sessions (cohort_id, number, title, starts_at) values (%s, 1, 'Week 1', now() + interval '10 days')", (newc,))
    sv = as_server()
    sv.execute("select answer_id::text, email, cohort_title, token::text from public.invitation_work() where slug = 'saturday-mornings-delete-me'")
    inv = sv.fetchall()
    check("the server lists an invitation for the person invited, at the address they gave",
          len(inv) == 1 and inv[0][1] == "lu@example.org" and inv[0][2] == "Saturday mornings (delete me)")
    lu_token = inv[0][3] if inv else None
    check("no one signed in can mark invitations sent", not attempt(as_user("ben"), "select public.invitation_sent(array[%s]::uuid[])", (inv[0][0],)))
    sv = as_server(); sv.execute("select public.invitation_sent(array[%s]::uuid[])", (inv[0][0],))
    check("marking it sent counts it once", sv.fetchall() == [(1,)])
    sv = as_server(); sv.execute("select count(*) from public.invitation_work() where slug = 'saturday-mornings-delete-me'")
    check("and it is not sent again", sv.fetchall() == [(0,)])
    su.execute("reset role")
    su.execute("delete from public.sessions where cohort_id = %s and number = 1", (newc,))
    claim = "select public.claim_invitation(%s::uuid)"
    check("following the link before joining claims nothing", attempt(as_user("dee"), claim, (lu_token,)) and last_rows == [("not joined",)])
    su.execute("reset role")
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (newc, people["dee"]))
    check("once joined, the invitation is claimed", attempt(as_user("dee"), claim, (lu_token,)) and last_rows == [("claimed",)])
    check("and the poll's address becomes their calendar address for this cohort",
          attempt(as_user("dee"), "select public.my_invite_address(%s)", (newc,))
          and last_rows[0][0] == {"email": "lu@example.org", "invites": True, "from": "cohort"})
    check("someone else cannot claim the same invitation", attempt(as_user("bea"), claim, (lu_token,)) and last_rows == [("taken",)])
    check("signed out, nothing is claimed", not attempt(as_user(None), claim, (lu_token,)))
    check("an address chosen on the account page wins",
          attempt(as_user("dee"), "insert into public.calendar_preferences (email) values ('dee@example.org') returning user_id::text") and last_rows == [(people["dee"],)]
          and attempt(as_user("dee"), "select public.my_invite_address(%s) ->> 'email'", (newc,)) and last_rows == [("dee@example.org",)])
    check("no one else reads it", attempt(as_user("cal"), "select count(*) from public.calendar_preferences") and last_rows == [(0,)])
    check("no one sets it for someone else",
          not attempt(as_user("cal"), "insert into public.calendar_preferences (user_id, email) values (%s, 'x@example.org')", (people["dee"],)))
    check("a person reads their own sign-in email", attempt(as_user("dee"), "select public.my_sign_in_email()") and last_rows == [("dee-signin@example.org",)])
    attempt(as_user("ben"), "insert into public.sessions (cohort_id, number, title, starts_at) values (%s, 0, 'Prep', now() + interval '3 days') returning id", (newc,))
    cal_s = last_rows[0][0]
    check("no one signed in can read the calendar's to-do list", not attempt(as_user("ben"), "select * from public.calendar_work()"))
    work = "select session_id::text, guests, want, event_id from public.calendar_work() where cohort_id = %s"
    sv = as_server(); sv.execute(work, (newc,)); got = sv.fetchall()
    check("a session still to come is on the calendar's list, with every learner and leader as a guest",
          len(got) == 1 and got[0][0] == cal_s and got[0][1] == ["ben@example.org", "dee@example.org"] and got[0][3] is None)
    sv = as_server(); sv.execute("select public.calendar_done(%s, 'evt1', 'https://meet.google.com/abc-defg-hij', %s)", (cal_s, got[0][2]))
    sv = as_server(); sv.execute(work, (newc,))
    check("once its event matches, it leaves the list", sv.fetchall() == [])
    check("and the session carries the event's own Meet link",
          attempt(as_user("dee"), "select meet_url from public.sessions where id = %s", (cal_s,)) and last_rows == [("https://meet.google.com/abc-defg-hij",)])
    sv = as_server(); sv.execute("select public.calendar_done(%s, 'evt1', 'https://meet.google.com/zzz-zzzz-zzz', %s)", (cal_s, got[0][2]))
    check("a session keeps the Meet link it has; the calendar's never writes over it",
          attempt(as_user("dee"), "select meet_url from public.sessions where id = %s", (cal_s,)) and last_rows == [("https://meet.google.com/abc-defg-hij",)])
    sv = as_server(); sv.execute("select meet_url from public.calendar_work() where session_id = %s", (cal_s,))
    attempt(as_user("dee"), "update public.calendar_preferences set invites = false returning 1")
    sv = as_server(); sv.execute("select meet_url from public.calendar_work() where session_id = %s", (cal_s,))
    check("the calendar's list hands the script the session's own link", sv.fetchall() == [("https://meet.google.com/abc-defg-hij",)])
    sv = as_server(); sv.execute(work, (newc,)); got = sv.fetchall()
    check("someone who turns invitations off comes off the guest list, and the event is changed",
          len(got) == 1 and got[0][1] == ["ben@example.org"] and got[0][3] == "evt1")
    check("their own address reads as none", attempt(as_user("dee"), "select public.my_invite_address(%s) -> 'email'", (newc,)) and last_rows == [(None,)])
    sv = as_server(); sv.execute("select public.calendar_done(%s, null, null, 'x', 'Calendar said no')", (cal_s,))
    sv = as_server(); sv.execute(work, (newc,))
    check("a problem leaves the session on the list", len(sv.fetchall()) == 1)
    check("no one signed in can say what the calendar did",
          not attempt(as_user("ben"), "select public.calendar_done(%s, 'evt2', null, 'x')", (cal_s,)))
    # A finished cohort's sessions to come leave the calendar (migration
    # 20261023040000).
    su.execute("reset role")
    su.execute("update public.sessions set calendar_event_id = 'evt1' where id = %s", (cal_s,))
    su.execute("update public.cohorts set status = 'finished' where id = %s", (newc,))
    sv = as_server(); sv.execute("select want, guests from public.calendar_work() where session_id = %s", (cal_s,))
    check("a finished cohort's session to come is on the list to cancel, with no guests", sv.fetchall() == [("cancel", [])])
    check("no one signed in can say an event was cancelled", not attempt(as_user("ben"), "select public.calendar_cancelled(%s)", (cal_s,)))
    sv = as_server(); sv.execute("select public.calendar_cancelled(%s)", (cal_s,))
    sv = as_server(); sv.execute("select count(*) from public.calendar_work() where session_id = %s", (cal_s,))
    check("once cancelled, it leaves the list and forgets its event", sv.fetchall() == [(0,)])

    # GitHub refresh tokens (migration 20261023020000): kept where no one
    # signed in can reach them, only the server.
    check("no one signed in reads the kept GitHub tokens", not attempt(as_user("ben"), "select * from private.github_tokens"))
    check("no one signed in reads them through the server's function", not attempt(as_user("ben"), "select * from public.github_token_get(%s)", (people["ben"],)))
    check("no one signed in keeps a token for someone", not attempt(as_user("dee"), "select public.github_token_put(%s, 1, 'r', null, null, null)", (people["ben"],)))
    sv = as_server(); sv.execute("select public.github_token_put(%s, 42, 'refresh-1', now() + interval '180 days', 'access-1', now() + interval '8 hours')", (people["ben"],))
    sv = as_server(); sv.execute("select github_id, refresh_token, access_token from public.github_token_get(%s)", (people["ben"],))
    check("the server keeps and reads a person's tokens", sv.fetchall() == [(42, "refresh-1", "access-1")])
    sv = as_server(); sv.execute("select public.github_token_drop(%s)", (people["ben"],))
    sv = as_server(); sv.execute("select count(*) from public.github_token_get(%s)", (people["ben"],))
    check("and forgets them", sv.fetchall() == [(0,)])
    # Guests by the call's link (migration 20261104030000).
    gid, cc, ss, kk = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into auth.users (id, raw_app_meta_data) values (%s, '{}')", (gid,))
    people["gus"] = gid
    su.execute("reset role")
    su.execute("insert into public.cohorts (id, slug, title, status, created_by) values (%s, 'guest-test', 'Guest test', 'running', %s)", (cc, people["ben"]))
    su.execute("insert into public.sessions (id, cohort_id, number, meet_url) values (%s, %s, 1, 'https://meet.google.com/gst-gstg-gst')", (ss, cc))
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cc, people["bea"]))
    su.execute("insert into public.live_checks (id, cohort_id, session_id, created_by, prompt, kind, state) values (%s, %s, %s, %s, 'Why?', 'short', 'open')", (kk, cc, ss, people["ben"]))
    g = as_user("gus"); g.execute("select count(*) from public.sessions where id = %s", (ss,))
    check("before the link, a guest reads nothing of the cohort", g.fetchall() == [(0,)])
    # Open rooms: anyone can ask whether a call is a cohort's, and learn only that.
    a = as_user(None); a.execute("select public.is_cohort_call('gst-gstg-gst'), public.is_cohort_call('qqq-qwqw-qqq'), public.is_cohort_call('%')")
    check("anyone can tell a cohort's call from any other, and a wildcard is no call", a.fetchall() == [(True, False, False)])
    g = as_user("gus"); g.execute("select public.join_call('qqq-qwqw-qqq')")
    check("a code that is no session's call joins nothing", g.fetchall() == [(None,)])
    g = as_user("gus"); g.execute("select public.join_call('gst-gstg-gst', 'Gus')")
    check("the call's code joins its cohort", str(g.fetchall()[0][0]) == cc)
    g = as_user("gus"); g.execute("select count(*) from public.sessions where id = %s", (ss,))
    check("after the link, a guest reads the session", g.fetchall() == [(1,)])
    g = as_user("gus"); g.execute("select count(*) from public.scene_notes where cohort_id = %s", (cc,))
    check("a guest still cannot read leader notes", g.fetchall() == [(0,)])
    check("a guest can answer", attempt(as_user("gus"), "insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'mine')", (kk, cc, gid)))
    check("a guest cannot tie themselves to a member", not attempt(as_user("gus"), "select public.tie_call_guest(%s, %s, %s)", (cc, gid, people["bea"])))
    check("a leader cannot tie a guest to someone outside the cohort", not attempt(as_user("ben"), "select public.tie_call_guest(%s, %s, %s)", (cc, gid, people["dee"])))
    check("a leader ties a guest to a member", attempt(as_user("ben"), "select public.tie_call_guest(%s, %s, %s)", (cc, gid, people["bea"])))
    b = as_user("bea"); b.execute("select body from public.live_answers where check_id = %s and user_id = %s", (kk, people["bea"]))
    check("the guest's answer is now the member's", b.fetchall() == [("mine",)])
    g = as_user("gus"); g.execute("select count(*) from public.live_answers where check_id = %s", (kk,))
    check("and the guest still sees it", g.fetchall() == [(1,)])
    k2 = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into public.live_checks (id, cohort_id, session_id, created_by, prompt, kind, state) values (%s, %s, %s, %s, 'And?', 'short', 'open')", (k2, cc, ss, people["ben"]))
    check("a tied guest's next answer goes through", attempt(as_user("gus"), "insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'next')", (k2, cc, gid)))
    su.execute("reset role")
    su.execute("select user_id::text from public.live_answers where check_id = %s", (k2,))
    check("and lands on the member", su.fetchall() == [(people["bea"],)])
    g = as_user("gus"); g.execute("select count(*) from public.profiles where id = %s", (people["bea"],))
    check("a guest can read the names of the people in the cohort", g.fetchall() == [(1,)])
    g = as_user("gus"); g.execute("select count(*) from public.profiles where id = %s", (people["dee"],))
    check("and no one else's", g.fetchall() == [(0,)])
    as_system()
    su.execute("update public.enrollments set app_url = 'https://bea.example/app/' where cohort_id = %s and user_id = %s", (cc, people["bea"]))
    check("a guest cannot put a member's app on the stage", not attempt(as_user("gus"), "select public.queue_member_app(%s, %s)", (ss, people["bea"])))
    check("a leader puts a member's app on the stage", attempt(as_user("ben"), "select public.queue_member_app(%s, %s)", (ss, people["bea"])))
    first_app = last_rows[0][0]
    attempt(as_user("ben"), "select public.queue_member_app(%s, %s)", (ss, people["bea"]))
    check("asking twice makes one item", last_rows[0][0] == first_app)
    as_system()
    su.execute("select kind from public.live_queue where id = %s", (first_app,))
    check("an app with no check goes up on the stage", su.fetchall() == [("app",)])
    su.execute("update public.enrollments set app_url = 'https://bea.onrender.com/', app_check = 'refuses' where cohort_id = %s and user_id = %s", (cc, people["bea"]))
    attempt(as_user("ben"), "select public.queue_member_app(%s, %s)", (ss, people["bea"]))
    as_system()
    su.execute("select kind from public.live_queue where id = %s", (last_rows[0][0],))
    check("an app whose check refuses goes up for everyone's own tab", su.fetchall() == [("tab",)])
    su.execute("update public.enrollments set app_url = 'https://bea.example/app/', app_check = null where cohort_id = %s and user_id = %s", (cc, people["bea"]))
    tied_session = ss
    check("a tied guest asks as the member", attempt(as_user("gus"), "insert into public.live_requests (cohort_id, session_id, user_id, kind, body) values (%s, %s, %s, 'other', 'please') returning id", (cc, tied_session, people["bea"])))
    req = last_rows[0][0]
    check("a learner cannot ask as someone else", not attempt(as_user("gus"), "insert into public.live_requests (cohort_id, session_id, user_id, kind) values (%s, %s, %s, 'board')", (cc, tied_session, people["ben"])))
    attempt(as_user("gus"), "update public.live_requests set state = 'done' where id = %s returning id", (req,))
    check("a learner cannot answer their own request", last_rows == [])
    check("a leader decides a request", attempt(as_user("ben"), "update public.live_requests set state = 'done' where id = %s returning id", (req,)))
    check("a tied guest shows work as the member", attempt(as_user("gus"), "insert into public.live_queue (cohort_id, session_id, user_id, kind, url) values (%s, %s, %s, 'app', 'https://bea.example/other/') returning id", (cc, tied_session, people["bea"])))
    # What happened in a session (migration 20261106040000).
    ev = "insert into public.session_events (cohort_id, session_id, user_id, kind, detail) values (%s, %s, %s, %s, %s) returning id"
    check("a learner keeps their own reaction", attempt(as_user("bea"), ev, (cc, ss, people["bea"], "reaction", "clap")))
    check("a learner cannot keep one for someone else", not attempt(as_user("bea"), ev, (cc, ss, people["ben"], "reaction", "clap")))
    check("a learner cannot write a stage move", not attempt(as_user("bea"), ev, (cc, ss, people["bea"], "stage", "scene:x")))
    check("someone outside the cohort cannot keep one", not attempt(as_user("dee"), ev, (cc, ss, people["dee"], "here", None)))
    check("a tied guest's reaction goes through", attempt(as_user("gus"), ev, (cc, ss, gid, "reaction", "love")))
    su.execute("reset role")
    su.execute("select user_id::text, via_guest::text from public.session_events where session_id = %s and detail = 'love'", (ss,))
    check("and lands on the member", su.fetchall() == [(people["bea"], gid)])
    g = as_user("gus"); g.execute("select count(*) from public.session_events where session_id = %s", (ss,))
    check("the guest sees only what they sent", g.fetchall() == [(1,)])
    g = as_user("bea"); g.execute("select count(*) from public.session_events where session_id = %s", (ss,))
    check("a learner sees their own", g.fetchall() == [(2,)])
    as_system()
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cc, people["dee"]))
    g = as_user("dee"); g.execute("select count(*) from public.session_events where session_id = %s", (ss,))
    check("another learner sees none of it", g.fetchall() == [(0,)])
    attempt(as_user("bea"), "update public.session_events set detail = 'x' where session_id = %s returning id", (ss,))
    check("a learner cannot rewrite what was kept", last_rows == [])
    attempt(as_user("bea"), "delete from public.session_events where session_id = %s returning id", (ss,))
    check("or delete it", last_rows == [])
    g = as_user("bea"); g.execute("select count(*) from public.session_events where session_id = %s and detail in ('clap', 'love')", (ss,))
    check("and both rows are still there", g.fetchall() == [(2,)])
    check("a leader moves the stage", attempt(as_user("ben"), "insert into public.show_state (session_id, cohort_id, current_scene, stage) values (%s, %s, 'open', 'scene') on conflict (session_id) do update set current_scene = 'moved' returning session_id", (ss, cc)))
    g = as_user("ben"); g.execute("select count(*) filter (where kind = 'stage'), count(*) from public.session_events where session_id = %s", (ss,))
    n = g.fetchall()[0]
    check("the move is kept, and a leader reads everything", n[0] >= 1 and n[1] >= 3)
    su.execute("reset role")
    su.execute("delete from public.enrollments where cohort_id = %s and user_id = %s", (cc, people["dee"]))
    # Who was speaking (migration 20261106050000): only the function writes.
    su.execute("reset role")
    su.execute("insert into public.session_talk (session_id, cohort_id, user_id, started_s, ended_s) values (%s, %s, %s, 0, 30), (%s, %s, %s, 30, 40)", (ss, cc, people["bea"], ss, cc, people["ben"]))
    su.execute("insert into public.session_reads (session_id, cohort_id, recording_url, state) values (%s, %s, 'https://drive.google.com/file/d/x/view', 'done')", (ss, cc))
    g = as_user("bea"); g.execute("select count(*) from public.session_talk where session_id = %s", (ss,))
    check("a learner reads only their own turns", g.fetchall() == [(1,)])
    g = as_user("ben"); g.execute("select count(*) from public.session_talk where session_id = %s", (ss,))
    check("a leader reads every turn", g.fetchall() == [(2,)])
    g = as_user("dee"); g.execute("select count(*) from public.session_talk where session_id = %s", (ss,))
    check("someone outside reads none", g.fetchall() == [(0,)])
    check("a learner cannot write a turn", not attempt(as_user("bea"), "insert into public.session_talk (session_id, cohort_id, user_id, started_s, ended_s) values (%s, %s, %s, 0, 9)", (ss, cc, people["bea"])))
    attempt(as_user("ben"), "update public.session_talk set ended_s = 999 where session_id = %s returning id", (ss,))
    check("a leader cannot change one", last_rows == [])
    su.execute("reset role")
    su.execute("insert into public.session_talk (session_id, cohort_id, name, started_s, ended_s) values (%s, %s, 'Host Account', 50, 60)", (ss, cc))
    check("a learner cannot say who a name is", not attempt(as_user("bea"), "select public.name_speaker(%s, 'Host Account', %s)", (ss, people["bea"])))
    check("a leader cannot name someone outside the cohort", not attempt(as_user("ben"), "select public.name_speaker(%s, 'Host Account', %s)", (ss, people["dee"])))
    check("a leader says who a name is", attempt(as_user("ben"), "select public.name_speaker(%s, 'Host Account', %s)", (ss, people["ben"])))
    su.execute("reset role")
    su.execute("select count(*) from public.session_talk where session_id = %s and user_id = %s and started_s = 50", (ss, people["ben"]))
    check("and the turn is theirs", su.fetchall() == [(1,)])
    # What was said (migration 20261107010000): the same terms as a turn.
    su.execute("insert into public.session_words (session_id, cohort_id, user_id, started_s, ended_s, body) values (%s, %s, %s, 0, 30, 'mine'), (%s, %s, %s, 30, 40, 'theirs')", (ss, cc, people["bea"], ss, cc, people["ben"]))
    su.execute("insert into public.session_words (session_id, cohort_id, name, started_s, ended_s, body) values (%s, %s, 'Someone Else', 50, 60, 'unnamed')", (ss, cc))
    g = as_user("bea"); g.execute("select body from public.session_words where session_id = %s", (ss,))
    check("a learner reads only their own words", g.fetchall() == [("mine",)])
    g = as_user("ben"); g.execute("select count(*) from public.session_words where session_id = %s", (ss,))
    check("a leader reads everyone's words", g.fetchall() == [(3,)])
    g = as_user("dee"); g.execute("select count(*) from public.session_words where session_id = %s", (ss,))
    check("someone outside reads no words", g.fetchall() == [(0,)])
    check("a learner cannot write words", not attempt(as_user("bea"), "insert into public.session_words (session_id, cohort_id, user_id, started_s, ended_s, body) values (%s, %s, %s, 0, 9, 'x')", (ss, cc, people["bea"])))
    attempt(as_user("ben"), "update public.session_words set body = 'changed' where session_id = %s returning id", (ss,))
    check("a leader cannot change words", last_rows == [])
    su.execute("reset role")
    su.execute("insert into public.session_talk (session_id, cohort_id, name, started_s, ended_s) values (%s, %s, 'Someone Else', 50, 60)", (ss, cc))
    check("naming someone reaches their words", attempt(as_user("ben"), "select public.name_speaker(%s, 'Someone Else', %s)", (ss, people["bea"])))
    su.execute("reset role")
    su.execute("select count(*) from public.session_words where session_id = %s and user_id = %s and name is null and started_s = 50", (ss, people["bea"]))
    check("and they can now read them", su.fetchall() == [(1,)])
    su.execute("reset role")
    check("a leader can undo a match", attempt(as_user("ben"), "select public.tie_call_guest(%s, %s, null)", (cc, gid)))
    su.execute("reset role")
    su.execute("select count(*) from public.live_answers where cohort_id = %s and user_id = %s", (cc, gid))
    check("and the answers go back to the guest", su.fetchall() == [(2,)])

    # A part's slides (migration 20261104050000): notes stay with leaders.
    sc = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into public.scenes (id, cohort_id, session_id, position, kind, title, minutes) values (%s, %s, %s, 0, 'talk', 'Talk', 5)", (sc, cc, ss))
    deck_src = "## One\n\n- shown\n\n> secret note\n\n---\n\n## Two\n"
    check("a learner cannot save slides", not attempt(as_user("bea"), "select public.save_scene_deck(%s, %s)", (sc, deck_src)))
    check("an agent cannot save slides", not attempt(as_agent("ben"), "select public.save_scene_deck(%s, %s)", (sc, deck_src)))
    check("a leader saves slides", attempt(as_user("ben"), "select public.save_scene_deck(%s, %s)", (sc, deck_src)))
    b = as_user("bea"); b.execute("select slides from public.scenes where id = %s", (sc,))
    shown = b.fetchall()[0][0] or ""
    check("a learner reads the slides", "## Two" in shown and "shown" in shown)
    check("and never the speaker notes", "secret" not in shown)
    b = as_user("bea"); b.execute("select count(*) from public.scene_decks where scene_id = %s", (sc,))
    check("a learner cannot read the source", b.fetchall() == [(0,)])
    x = as_user("ben"); x.execute("select body from public.scene_decks where scene_id = %s", (sc,))
    check("a leader reads the source with its notes", "secret note" in x.fetchall()[0][0])
    check("clearing the text clears the slides", attempt(as_user("ben"), "select public.save_scene_deck(%s, '')", (sc,)))
    su.execute("reset role")
    su.execute("select slides from public.scenes where id = %s", (sc,))
    check("and leaves no slides behind", su.fetchall() == [(None,)])

    # Breakouts (migration 20261104060000): rooms lent from one pool.
    su.execute("reset role")
    su.execute("insert into public.breakout_rooms (url) values ('https://meet.google.com/aaa-aaaa-aaa'), ('https://meet.google.com/bbb-bbbb-bbb')")
    two = json.dumps([[people["bea"]], [gid]])
    check("a learner cannot launch breakouts", not attempt(as_user("bea"), "select public.launch_breakouts(%s, %s::jsonb)", (ss, two)))
    b = as_user("bea"); b.execute("select count(*) from public.breakout_rooms")
    check("no one reads the pool directly", b.fetchall() == [(0,)])
    check("a leader launches breakouts", attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb)", (ss, two)))
    su.execute("reset role")
    su.execute("select g.name, count(m.user_id) from public.groups g left join public.group_members m on m.group_id = g.id where g.cohort_id = %s and g.breakout group by 1 order by 1", (cc,))
    check("each room gets its people, guests too", su.fetchall() == [("Room 1", 1), ("Room 2", 1)])
    check("asking for more rooms than are free says so", not attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb)", (ss, json.dumps([[], [], []]))))
    check("someone outside the cohort is left out", attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb)", (ss, json.dumps([[people["dee"]]]))))
    su.execute("reset role")
    su.execute("select count(m.user_id) from public.groups g left join public.group_members m on m.group_id = g.id where g.cohort_id = %s and g.breakout and g.ended_at is null", (cc,))
    check("and never placed in a room", su.fetchall() == [(0,)])
    check("a learner cannot end breakouts", not attempt(as_user("bea"), "select public.end_breakouts(%s)", (cc,)))
    check("a leader ends them", attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,)))
    su.execute("reset role")
    su.execute("select (select count(*) from public.groups where cohort_id = %s and breakout and ended_at is null), (select count(*) from public.breakout_rooms where cohort_id is not null)", (cc,))
    check("ending gives the rooms back", su.fetchall() == [(0, 0)])
    # A room's work outlives the room (migration 20261112050000).
    su.execute("insert into public.workbooks (cohort_id, session_id, kind, title, blocks) values (%s, %s, 'group', 'Room work', '[]'::jsonb) returning id", (cc, ss))
    gwb = su.fetchone()[0]
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb)", (ss, json.dumps([[people["bea"]]])))
    su.execute("reset role")
    su.execute("select id from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    room = su.fetchone()[0]
    su.execute("insert into public.workbook_answers (workbook_id, cohort_id, group_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"Ours\"}')", (gwb, cc, room))
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    su.execute("reset role")
    su.execute("select value->>'text' from public.workbook_answers where group_id = %s", (room,))
    check("a room's workbook answers stay after breakouts end", su.fetchall() == [("Ours",)])
    su.execute("select g.meet_url is null, g.ended_at is not null, g.session_id = %s, (select count(*) from public.group_members m where m.group_id = g.id) from public.groups g where g.id = %s", (ss, room))
    check("an ended room keeps its people and its session, and loses its link", su.fetchall() == [(True, True, True, 1)])
    # A name and a prompt per room, and a message to one room (migration 20261203070000).
    check("a leader launches rooms with names and prompts", attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb, %s::jsonb)",
          (ss, json.dumps([[people["bea"]], [gid]]), json.dumps(["Pricing", ""]), json.dumps(["  Pick   one price ", ""]))))
    su.execute("reset role")
    su.execute("select name, prompt from public.groups where cohort_id = %s and breakout and ended_at is null order by name", (cc,))
    check("each room keeps its name and prompt, and a blank is Room N with none", su.fetchall() == [("Pricing", "Pick one price"), ("Room 2", None)])
    su.execute("select id from public.groups where cohort_id = %s and breakout and ended_at is null and name = 'Pricing'", (cc,))
    pricing = su.fetchone()[0]
    note1 = "insert into public.live_signals (cohort_id, session_id, created_by, kind, body, group_id) values (%s, %s, %s, %s, %s, %s) returning id"
    check("a leader sends a message to one room", attempt(as_user("ben"), note1, (cc, ss, people["ben"], "note", "Only you", pricing)))
    check("a learner cannot", not attempt(as_user("bea"), note1, (cc, ss, people["bea"], "note", "Only you", pricing)))
    check("an agent cannot", not attempt(as_agent("ben"), note1, (cc, ss, people["ben"], "note", "Only you", pricing)))
    check("only a note names a room", not attempt(as_user("ben"), "insert into public.live_signals (cohort_id, session_id, created_by, kind, group_id) values (%s, %s, %s, 'together', %s)", (cc, ss, people["ben"], pricing)))
    check("a message never goes to an ended room", not attempt(as_user("ben"), note1, (cc, ss, people["ben"], "note", "Too late", room)))
    su.execute("reset role")
    su.execute("select id from public.live_signals where group_id = %s", (pricing,))
    one_note = su.fetchone()[0]
    check("the room a message went to never changes", not attempt(as_user("ben"), "update public.live_signals set group_id = null where id = %s", (one_note,)))
    check("a learner cannot launch with names", not attempt(as_user("bea"), "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb, %s::jsonb)", (ss, two, json.dumps(["A", "B"]), None)))
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    # A fresh Meet call for each room, the pool as fallback (migration 20261204020000).
    launch5 = "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb)"
    fresh = json.dumps(["https://meet.google.com/ccc-cccc-ccc", "https://meet.google.com/ddd-dddd-ddd"])
    check("a learner cannot launch with fresh calls", not attempt(as_user("bea"), launch5, (ss, two, None, None, fresh)))
    check("a leader launches rooms in fresh calls", attempt(as_user("ben"), launch5, (ss, two, None, None, fresh)))
    su.execute("reset role")
    su.execute("select (select array_agg(meet_url order by name) from public.groups where cohort_id = %s and breakout and ended_at is null), (select count(*) from public.breakout_rooms where cohort_id is not null)", (cc,))
    check("each room is its fresh call, and no pool link is lent", su.fetchall() == [(["https://meet.google.com/ccc-cccc-ccc", "https://meet.google.com/ddd-dddd-ddd"], 0)])
    # Countdown, then end room calls (migration 20261209050000): a fresh call
    # is marked as the app's, so the leader's panel may end it at zero.
    su.execute("select array_agg(app_made order by name) from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    check("a room in a fresh call is marked as a call the app made", su.fetchall() == [([True, True],)])
    check("a learner cannot mark a room's call as the app's, or give it more time",
          attempt(as_user("bea"), "update public.groups set app_made = false, ends_at = now() + interval '5 minutes' where cohort_id = %s and breakout and ended_at is null returning id", (cc,)) and last_rows == [])
    check("a leader gives one room more time",
          attempt(as_user("ben"), "update public.groups set ends_at = now() + interval '5 minutes' where cohort_id = %s and breakout and ended_at is null and meet_url = 'https://meet.google.com/ccc-cccc-ccc' returning id", (cc,)) and len(last_rows) == 1)
    b = as_user("bea"); b.execute("select count(*) from public.groups where cohort_id = %s and breakout and ended_at is null and ends_at is not null", (cc,))
    check("and the cohort reads that room's own end", b.fetchall() == [(1,)])
    check("a learner asks for more time",
          attempt(as_user("bea"), "insert into public.live_requests (cohort_id, session_id, user_id, kind, body) values (%s, %s, %s, 'time', 'Room 1') returning id", (cc, ss, people["bea"])) and len(last_rows) == 1)
    su.execute("reset role")
    check("one call for each room, or none", not attempt(as_user("ben"), launch5, (ss, two, None, None, json.dumps(["https://meet.google.com/ccc-cccc-ccc"]))))
    check("a link that is not a Meet call, or is a pool link, takes the pool", attempt(as_user("ben"), launch5, (ss, two, None, None, json.dumps(["https://example.com/abc-defg-hij", "https://meet.google.com/aaa-aaaa-aaa"]))))
    su.execute("reset role")
    su.execute("select (select count(*) from public.groups g join public.breakout_rooms b on b.url = g.meet_url where g.cohort_id = %s and g.breakout and g.ended_at is null), (select count(*) from public.breakout_rooms where cohort_id = %s)", (cc, cc))
    check("so both rooms are lent from the pool", su.fetchall() == [(2, 2)])
    su.execute("select bool_or(app_made) from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    check("and no pool room, even a pool link passed as fresh, is marked as the app's", su.fetchall() == [(False,)])
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    # Back to the main room, hidden per launch (migration 20261203080000).
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb)", (ss, json.dumps([[people["bea"]]])))
    b = as_user("bea"); b.execute("select back_on_own from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    check("a launched room lets learners come back early by default", b.fetchall() == [(True,)])
    check("a learner cannot hide the way back",
          attempt(as_user("bea"), "update public.groups set back_on_own = false where cohort_id = %s and breakout and ended_at is null returning id", (cc,)) and last_rows == [])
    check("a leader hides it for this launch",
          attempt(as_user("ben"), "update public.groups set back_on_own = false where cohort_id = %s and breakout and ended_at is null returning back_on_own", (cc,)) and last_rows == [(False,)])
    b = as_user("bea"); b.execute("select back_on_own from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    check("and the room's learners read that", b.fetchall() == [(False,)])
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))

    # Recording breakout rooms (migration 20261204010000; Ben, December 4, 2026:
    # the leader turns it on, anyone in the room can say Not this time before it
    # starts, the leaders and that room watch, and nothing reads it).
    rae = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into auth.users (id, raw_user_meta_data) values (%s, '{\"user_name\": \"rae\", \"provider_id\": \"424242\"}')", (rae,))
    people["rae"] = rae
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cc, rae))
    su.execute("update auth.users set email = 'ben@example.org' where id = %s", (people["ben"],))
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb)", (ss, json.dumps([[people["bea"], rae], [gid]]), json.dumps(["Pricing", "Onboarding"])))
    su.execute("reset role")
    su.execute("select name, id from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    rr = dict(su.fetchall())
    r_pricing, r_onboard = rr["Pricing"], rr["Onboarding"]
    b = as_user("bea"); b.execute("select record_asked from public.groups where id = %s", (r_pricing,))
    check("a launched room is not asked to record by default", b.fetchall() == [(False,)])
    check("nobody records a room the leader did not ask for", not attempt(as_user("bea"), "select public.start_room_recording(%s)", (r_pricing,)))
    check("a learner cannot ask for the rooms to be recorded",
          attempt(as_user("bea"), "update public.groups set record_asked = true where id = %s returning id", (r_pricing,)) and last_rows == [])
    check("a leader asks for this launch's rooms to be recorded",
          attempt(as_user("ben"), "update public.groups set record_asked = true where cohort_id = %s and breakout and ended_at is null returning id", (cc,)) and len(last_rows) == 2)
    check("someone in another room cannot decline for this one", not attempt(as_user("gus"), "select public.decline_room_recording(%s)", (r_pricing,)))
    check("nor start recording it", not attempt(as_user("gus"), "select public.start_room_recording(%s)", (r_pricing,)))
    check("nor can the leader, who is not in it", not attempt(as_user("ben"), "select public.start_room_recording(%s)", (r_pricing,)))
    check("an agent cannot start one", not attempt(as_agent("bea"), "select public.start_room_recording(%s)", (r_pricing,)))
    check("an agent cannot decline", not attempt(as_agent("bea"), "select public.decline_room_recording(%s)", (r_pricing,)))
    check("no one writes a recording row directly",
          not attempt(as_user("bea"), "insert into public.room_recordings (cohort_id, session_id, group_id, created_by) values (%s, %s, %s, %s)", (cc, ss, r_pricing, people["bea"])))
    check("anyone in the room can choose Not this time", attempt(as_user("rae"), "select public.decline_room_recording(%s)", (r_pricing,)))
    check("then nobody can start recording that room", not attempt(as_user("bea"), "select public.start_room_recording(%s)", (r_pricing,)) and "Not this time" in last_reason[0])
    check("and the leader cannot take the Not this time back",
          attempt(as_user("ben"), "delete from public.room_recording_declines where group_id = %s returning 1", (r_pricing,)) and last_rows == [])
    b = as_user("bea"); b.execute("select count(*) from public.room_recording_declines where group_id = %s", (r_pricing,))
    check("the room reads that it declined", b.fetchall() == [(1,)])
    b = as_user("gus"); b.execute("select count(*) from public.room_recording_declines where group_id = %s", (r_pricing,))
    check("another room does not", b.fetchall() == [(0,)])
    ok = attempt(as_user("gus"), "select public.start_room_recording(%s)", (r_onboard,))
    rec1 = last_rows[0][0] if ok else None
    check("someone in a room that did not decline starts recording it", ok and rec1 is not None)
    check("a second recorder waits until the first stops", not attempt(as_user("gus"), "select public.start_room_recording(%s)", (r_onboard,)))
    check("once it has started, Not this time is too late", not attempt(as_user("gus"), "select public.decline_room_recording(%s)", (r_onboard,)))
    seen = {}
    for who in ["ben", "gus", "bea", "cal"]:
        x = as_user(who); x.execute("select count(*) from public.room_recordings where id = %s", (rec1,)); seen[who] = x.fetchall()[0][0]
    check("the leaders and that room read the recording, and nobody else", seen == {"ben": 1, "gus": 1, "bea": 0, "cal": 0})
    check("only the recorder stops it", not attempt(as_user("ben"), "select public.finish_room_recording(%s)", (rec1,)))
    check("the recorder stops it", attempt(as_user("gus"), "select public.finish_room_recording(%s)", (rec1,)))
    check("only the recorder learns whom to share it with", attempt(as_user("bea"), "select * from public.room_recording_leaders(%s)", (rec1,)) and last_rows == [])
    check("the recorder learns the leaders' addresses", attempt(as_user("gus"), "select * from public.room_recording_leaders(%s)", (rec1,)) and last_rows == [("ben@example.org",)])
    check("a link that is not a Drive file is refused",
          not attempt(as_user("gus"), "select public.finish_room_recording(%s, 'https://example.org/v')", (rec1,)))
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    check("the recorder adds its Drive link after the rooms end",
          attempt(as_user("gus"), "select public.finish_room_recording(%s, 'https://drive.google.com/file/d/roomrecording0001/view')", (rec1,)))
    a = as_user(None); a.execute("select public.exchange_video_known('roomrecording0001')")
    check("the video relay plays a room's recording", a.fetchall() == [(True,)])
    su.execute("reset role")
    su.execute("select recording_url from public.sessions where id = %s", (ss,))
    check("a room's recording never becomes the session's recording, so nothing reads it", su.fetchall() == [(None,)])
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb)", (ss, json.dumps([[rae]])))
    su.execute("reset role")
    su.execute("select id from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    r_rae = su.fetchone()[0]
    b = as_user("rae"); b.execute("select record_asked from public.groups where id = %s", (r_rae,))
    check("the next launch is not recorded unless asked again", b.fetchall() == [(False,)])
    attempt(as_user("ben"), "update public.groups set record_asked = true where id = %s returning id", (r_rae,))
    ok = attempt(as_user("rae"), "select public.start_room_recording(%s)", (r_rae,))
    rec2 = last_rows[0][0] if ok else None
    check("the recorder can delete their account", ok and attempt(as_user("rae"), "select public.delete_my_account()"))
    su.execute("reset role")
    su.execute("select r.created_by, (select count(*) from auth.users where id = %s) from public.room_recordings r where r.id = %s", (rae, rec2))
    check("and the room keeps its recording, forgetting only who made it", su.fetchall() == [(None, 0)])
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))

    # The rooms on the main call's stage, and the one thing each room marks to
    # show (migration 20261204050000; Ben, December 4, 2026).
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb)", (ss, json.dumps([[people["bea"]], [gid]]), json.dumps(["Pricing", "Onboarding"])))
    su.execute("reset role")
    su.execute("select name, id from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    rv = dict(su.fetchall())
    rv_p, rv_o = rv["Pricing"], rv["Onboarding"]
    su.execute("insert into public.workbooks (cohort_id, session_id, kind, title, blocks) values (%s, %s, 'group', 'Pricing work', '[]'::jsonb) returning id", (cc, ss))
    rv_wb = su.fetchone()[0]
    su.execute("insert into public.workbook_answers (workbook_id, cohort_id, group_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"Per seat\"}')", (rv_wb, cc, rv_p))
    pick_sql = "select public.pick_room_show(%s, %s::jsonb)"
    rv_ans = json.dumps({"kind": "answer", "workbook": str(rv_wb), "block": "b1"})
    board = json.dumps({"kind": "board"})
    su.execute("insert into public.live_signals (cohort_id, session_id, created_by, kind, created_at) values (%s, %s, %s, 'together', now() - interval '1 minute')", (cc, ss, people["ben"]))
    check("with no rooms running, a room cannot mark what it shows", not attempt(as_user("bea"), pick_sql, (rv_p, rv_ans)))
    su.execute("reset role")
    su.execute("insert into public.live_signals (cohort_id, session_id, created_by, kind, ends_at) values (%s, %s, %s, 'rooms', now() + interval '10 minutes')", (cc, ss, people["ben"]))
    check("someone in a room marks one of its answers to show", attempt(as_user("bea"), pick_sql, (rv_p, rv_ans)))
    b = as_user("bea"); b.execute("select show_pick from public.groups where id = %s", (rv_p,))
    check("and the room reads its mark", b.fetchall() == [(json.loads(rv_ans),)])
    check("someone in another room cannot mark this one", not attempt(as_user("gus"), pick_sql, (rv_p, board)))
    check("nor can the leader", not attempt(as_user("ben"), pick_sql, (rv_p, board)))
    check("nor an agent", not attempt(as_agent("bea"), pick_sql, (rv_p, board)))
    check("an answer the room has not saved cannot be marked",
          not attempt(as_user("bea"), pick_sql, (rv_p, json.dumps({"kind": "answer", "workbook": str(rv_wb), "block": "b9"}))))
    check("only the app of someone in the room", not attempt(as_user("bea"), pick_sql, (rv_p, json.dumps({"kind": "app", "user": gid}))))
    check("anything but the four kinds is refused", not attempt(as_user("bea"), pick_sql, (rv_p, json.dumps({"kind": "board", "url": "https://example.org"}))))
    check("the app of someone in the room can be marked instead", attempt(as_user("bea"), pick_sql, (rv_p, json.dumps({"kind": "app", "user": people["bea"]}))))
    check("no one writes the mark directly",
          attempt(as_user("bea"), "update public.groups set show_pick = '{\"kind\": \"board\"}' where id = %s returning id", (rv_p,)) and last_rows == [])
    su.execute("reset role")
    check("the table refuses a mark of the wrong shape", not attempt(su, "update public.groups set show_pick = '{\"kind\": \"video\"}' where id = %s", (rv_p,)))
    check("a guest marks their own room's board", attempt(as_user("gus"), pick_sql, (rv_o, board)))
    check("and can unmark it", attempt(as_user("gus"), pick_sql, (rv_o, None)))
    attempt(as_user("gus"), pick_sql, (rv_o, board))
    # A room shows its screen (C5, migration 20261209060000): its pick is the
    # screen's id, only a leader's press puts that screen up, and anyone in
    # the room stops it at any time.
    scr1, scr2 = str(uuid.uuid4()), str(uuid.uuid4())
    def screen_pick(s): return json.dumps({"kind": "screen", "screen": s})
    up_sql, stop_sql = "select public.put_up_room_screen(%s, %s)", "select public.stop_room_screen(%s, %s)"
    check("someone in a room shares its screen as its pick", attempt(as_user("bea"), pick_sql, (rv_p, screen_pick(scr1))))
    check("a screen pick of the wrong shape is refused", not attempt(as_user("bea"), pick_sql, (rv_p, json.dumps({"kind": "screen", "screen": "x"}))))
    check("a learner cannot put a room's screen up", not attempt(as_user("bea"), up_sql, (rv_p, scr1)))
    check("nor an agent", not attempt(as_agent("ben"), up_sql, (rv_p, scr1)))
    check("a leader cannot put up a screen the room is not sharing", not attempt(as_user("ben"), up_sql, (rv_p, scr2)))
    check("a leader puts up the screen the room shares", attempt(as_user("ben"), up_sql, (rv_p, scr1)))
    attempt(as_user("ben"), "insert into public.show_state (session_id, cohort_id, stage, stage_ref) values (%s, %s, 'room', %s) on conflict (session_id) do update set stage = 'room', stage_ref = excluded.stage_ref returning stage", (ss, cc, rv_p))
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    out = b.fetchall()[0][0]
    check("the stage reads the room's screen and the leader's press", out["pick"] == {"kind": "screen", "screen": scr1} and out["screen_up"] == scr1)
    check("someone in another room cannot stop it", not attempt(as_user("gus"), stop_sql, (rv_p, scr1)))
    check("stopping another screen changes nothing", attempt(as_user("bea"), stop_sql, (rv_p, scr2)) and last_rows == [(False,)])
    check("someone in the room stops it", attempt(as_user("bea"), stop_sql, (rv_p, scr1)) and last_rows == [(True,)])
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    out = b.fetchall()[0][0]
    check("then the stage reads that the screen put up has stopped", out["pick"] is None and out["screen_up"] == scr1)
    check("a leader's press for a room not sharing records no screen", attempt(as_user("ben"), up_sql, (rv_p, None)))
    b = as_user("bea"); b.execute("select screen_up from public.groups where id = %s", (rv_p,))
    check("so the room's screen_up is empty", b.fetchall() == [(None,)])
    check("no learner writes screen_up directly",
          attempt(as_user("bea"), "update public.groups set screen_up = %s where id = %s returning id", (scr1, rv_p)) and last_rows == [])
    attempt(as_user("bea"), pick_sql, (rv_p, json.dumps({"kind": "app", "user": people["bea"]})))
    show_rooms ="insert into public.show_state (session_id, cohort_id, stage) values (%s, %s, 'rooms') on conflict (session_id) do update set stage = 'rooms', stage_ref = null returning stage"
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    before = b.fetchall()[0][0]
    check("the rooms are not read for the stage until a leader puts them up", not before or before.get("kind") != "rooms")
    check("a leader puts the rooms on the stage", attempt(as_user("ben"), show_rooms, (ss, cc)))
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    out = b.fetchall()[0][0]
    check("everyone in the cohort reads every open room for the stage", out["kind"] == "rooms" and sorted(r["name"] for r in out["rooms"]) == ["Onboarding", "Pricing"])
    pr = [r for r in out["rooms"] if r["name"] == "Pricing"][0]
    check("with its people, its answers, and its mark",
          pr["pick"] == {"kind": "app", "user": people["bea"]} and pr["answers"][0]["value"] == {"text": "Per seat"} and [x["id"] for x in pr["people"]] == [people["bea"]])
    d = as_user("dee"); d.execute("select public.on_stage(%s)", (ss,))
    check("someone outside the cohort reads nothing", d.fetchall() == [(None,)])
    su.execute("reset role")
    # A room's own board counts as saved work (migration 20261204100000; The
    # rooms, rule 2): only something of the room's, never the part's template
    # or what was erased.
    def board_at_of(room):
        b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
        rr = [r for r in b.fetchall()[0][0]["rooms"] if r["id"] == str(room)][0]
        su.execute("reset role")
        return rr.get("board_at", "missing")
    check("a room with no board has no board work", board_at_of(rv_p) is None)
    su.execute("insert into public.boards (cohort_id, session_id, group_id, scene) values (%s, %s, %s, %s::jsonb) on conflict (session_id, group_id, part_key) do update set scene = excluded.scene",
               (cc, ss, rv_p, json.dumps({"elements": [{"id": "tpl-columns-1", "type": "text", "isDeleted": False}]})))
    check("the part's template alone is not the room's work", board_at_of(rv_p) is None)
    su.execute("update public.boards set scene = %s::jsonb where group_id = %s", (json.dumps({"elements": [{"id": "tpl-columns-1", "type": "text"}, {"id": "n1", "type": "rectangle", "isDeleted": True}]}), rv_p))
    check("nor is something erased", board_at_of(rv_p) is None)
    su.execute("update public.boards set scene = %s::jsonb where group_id = %s", (json.dumps({"elements": [{"id": "tpl-columns-1", "type": "text"}, {"id": "n2", "type": "rectangle", "customData": {"note": True}}]}), rv_p))
    check("a note the room wrote on its board is its work, for everyone's stage", board_at_of(rv_p) is not None)
    su.execute("update public.live_signals set cleared_at = now() where cohort_id = %s and kind = 'rooms' and cleared_at is null", (cc,))
    check("after the call back the mark is set", not attempt(as_user("bea"), pick_sql, (rv_p, board)) and "called back" in last_reason[0])
    su.execute("reset role")
    su.execute("update public.groups set show_pick = %s::jsonb where id = %s", (screen_pick(scr2), rv_p))
    check("after the call back, the room can still stop its screen", attempt(as_user("bea"), stop_sql, (rv_p, scr2)) and last_rows == [(True,)])
    su.execute("reset role")
    su.execute("update public.groups set show_pick = %s::jsonb where id = %s", (json.dumps({"kind": "app", "user": people["bea"]}), rv_p))
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    out = b.fetchall()[0][0]
    # Every launch in this test ends in one transaction, so at one time; in a
    # class a launch's rooms are the ones that ended last.
    check("once the rooms end, the stage reads the rooms that ended last, for the debrief",
          {"Onboarding", "Pricing"} <= {r["name"] for r in out["rooms"]} and all(r["ended"] for r in out["rooms"]))
    check("an ended room cannot be marked", not attempt(as_user("bea"), pick_sql, (rv_p, None)))
    attempt(as_user("ben"), "update public.show_state set stage = 'room', stage_ref = %s where session_id = %s returning 1", (rv_p, ss))
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    out = b.fetchall()[0][0]
    check("one room put up at the debrief carries its mark", out["kind"] == "room" and out["pick"] == {"kind": "app", "user": people["bea"]} and out["id"] == str(rv_p))
    attempt(as_user("ben"), "update public.show_state set stage = 'scene', stage_ref = null where session_id = %s returning 1", (ss,))
    # A room's board is for anyone in that room's call, a call guest too
    # (migration 20261204090000; ADDON-DESIGN.md, The rooms, rule 8; the real
    # call of December 4, 2026).
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb)", (ss, json.dumps([[people["bea"]], [gid]]), json.dumps(["Pricing", "Onboarding"])))
    su.execute("reset role")
    su.execute("select name, id from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    rb = dict(su.fetchall())
    attempt(as_user("ben"), "select id from public.open_board(%s, %s, %s)", (cc, ss, rb["Onboarding"]))
    gb_on = last_rows[0][0]
    attempt(as_user("ben"), "select id from public.open_board(%s, %s, %s)", (cc, ss, rb["Pricing"]))
    gb_pr = last_rows[0][0]
    g = as_user("gus"); g.execute("select id from public.open_board(%s, %s, %s)", (cc, ss, rb["Onboarding"]))
    check("a call guest in a room opens that room's board", g.fetchall() == [(gb_on,)])
    check("and draws on it",
          attempt(as_user("gus"), "select saved from public.save_board(%s, 0, %s)", (gb_on, json.dumps([el("gus1", 1, 1)]))) and last_rows == [(True,)])
    check("and hears its live strokes", can_listen("gus", "board:" + str(gb_on)))
    g = as_user("gus"); g.execute("select count(*) from public.open_board(%s, %s, %s)", (cc, ss, rb["Pricing"]))
    check("a call guest in another room cannot open this room's board", g.fetchall() == [(0,)])
    g = as_user("gus"); g.execute("select generation, saved from public.save_board(%s, 0, %s)", (gb_pr, json.dumps([el("gus2", 1, 1)])))
    check("nor draw on it", g.fetchall() == [(None, False)])
    check("nor hear it", not can_listen("gus", "board:" + str(gb_pr)))
    b = as_user("bea"); b.execute("select count(*) from public.boards where id = %s", (gb_on,))
    check("a learner in another room still cannot see a guest's room board", b.fetchall() == [(0,)])
    d = as_user("dee"); d.execute("select count(*) from public.open_board(%s, %s, %s)", (cc, ss, rb["Onboarding"]))
    check("someone outside the cohort cannot open a room's board", d.fetchall() == [(0,)])
    d = as_user("dee"); d.execute("select generation, saved from public.save_board(%s, 0, %s)", (gb_on, json.dumps([el("dee1", 1, 1)])))
    check("nor draw on it", d.fetchall() == [(None, False)])
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    # What travels between the rooms and the main call (migration
    # 20261209020000; Ben, December 5, 2026: "Rooms should be able to send as
    # many messages back as they want. The session question should be
    # answered in the way that it has been asked.").
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb)", (ss, json.dumps([[people["bea"]], [gid]]), json.dumps(["Pricing", "Onboarding"])))
    su.execute("reset role")
    su.execute("select name, id from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    rm = dict(su.fetchall())
    rm_a, rm_b = rm["Pricing"], rm["Onboarding"]
    su.execute("delete from public.live_signals where cohort_id = %s and kind in ('rooms', 'together')", (cc,))
    su.execute("insert into public.live_signals (cohort_id, session_id, created_by, kind, ends_at) values (%s, %s, %s, 'rooms', now() + interval '10 minutes') returning id", (cc, ss, people["ben"]))
    rm_sig = su.fetchone()[0]
    say, reply, answer = "select public.room_say(%s, %s)", "select public.room_reply(%s, %s)", "select public.room_answer(%s, %s::jsonb)"
    check("someone in a room messages their leader", attempt(as_user("bea"), say, (rm_a, "We need five more minutes")))
    check("a member of room A cannot post in room B's thread", not attempt(as_user("bea"), say, (rm_b, "Hello")))
    check("a guest learner posts in their own room", attempt(as_user("gus"), say, (rm_b, "Is the second question about pricing?")))
    check("and only in their own room", not attempt(as_user("gus"), say, (rm_a, "Hello")))
    check("someone outside the cohort cannot post", not attempt(as_user("dee"), say, (rm_a, "Hello")))
    check("an agent cannot post", not attempt(as_agent("bea"), say, (rm_a, "Hello")))
    check("a message is at most 200 characters", not attempt(as_user("bea"), say, (rm_a, "x" * 201)))
    check("an empty message is refused", not attempt(as_user("bea"), say, (rm_a, "   ")))
    check("no one writes a message directly",
          not attempt(as_user("bea"), "insert into public.room_posts (cohort_id, session_id, group_id, kind, user_id, body) values (%s, %s, %s, 'say', %s, 'hi')", (cc, ss, rm_a, people["bea"])))
    check("a learner cannot reply", not attempt(as_user("bea"), reply, (rm_a, "Yes")))
    check("nor can a guest", not attempt(as_user("gus"), reply, (rm_b, "Yes")))
    check("nor a leader's agent", not attempt(as_agent("ben"), reply, (rm_a, "Yes")))
    check("only leaders reply, to that room alone", attempt(as_user("ben"), reply, (rm_a, "Take five more")))
    seen = {}
    for who, room in [("bea", rm_a), ("bea", rm_b), ("gus", rm_b), ("gus", rm_a), ("ben", rm_a), ("ben", rm_b), ("cal", rm_a), ("dee", rm_a)]:
        x = as_user(who); x.execute("select count(*) from public.room_posts where group_id = %s", (room,)); seen[who + ":" + ("A" if room == rm_a else "B")] = x.fetchall()[0][0]
    check("a room's thread is read by that room and the leaders, and nobody else",
          seen == {"bea:A": 2, "bea:B": 0, "gus:B": 1, "gus:A": 0, "ben:A": 2, "ben:B": 1, "cal:A": 0, "dee:A": 0})
    # A room with only a prompt answers in its own words.
    check("someone in a room gives its answer in words", attempt(as_user("bea"), answer, (rm_a, json.dumps({"body": "Per seat, with a free tier"}))))
    check("and anyone in it changes it, keeping one answer", attempt(as_user("bea"), answer, (rm_a, json.dumps({"body": "Per seat"}))))
    su.execute("reset role")
    su.execute("select count(*), max(body) from public.room_posts where group_id = %s and kind = 'answer'", (rm_a,))
    check("so the room has one answer", su.fetchall() == [(1, "Per seat")])
    check("an answer in words is at most 400 characters", not attempt(as_user("bea"), answer, (rm_a, json.dumps({"body": "x" * 401}))))
    check("someone in another room cannot answer for this one", not attempt(as_user("gus"), answer, (rm_a, json.dumps({"body": "No"}))))
    check("nor can the leader", not attempt(as_user("ben"), answer, (rm_a, json.dumps({"body": "No"}))))
    # The session question, asked of the room: one answer, the way it was asked.
    su.execute("insert into public.live_checks (cohort_id, session_id, created_by, prompt, choices) values (%s, %s, %s, 'Which price first?', array['Per seat', 'Flat']) returning id", (cc, ss, people["ben"]))
    rq = su.fetchone()[0]
    check("a learner cannot give the rooms a question", not attempt(as_user("bea"), "select public.ask_rooms(%s, %s, 'room')", (ss, rq)))
    check("a question from no session of this cohort is refused", not attempt(as_user("ben"), "select public.ask_rooms(%s, %s, 'room')", (ss, str(uuid.uuid4()))))
    check("a leader gives every open room the question, asked of the room",
          attempt(as_user("ben"), "select public.ask_rooms(%s, %s, 'room')", (ss, rq)) and last_rows == [(2,)])
    check("a room answers it as the question asks", attempt(as_user("bea"), answer, (rm_a, json.dumps({"choice": 2}))))
    check("an answer that does not fit is refused", not attempt(as_user("bea"), answer, (rm_a, json.dumps({"choice": 5}))))
    check("so are words for a choice", not attempt(as_user("bea"), answer, (rm_a, json.dumps({"body": "Flat"}))))
    attempt(as_user("ben"), show_rooms, (ss, cc))
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    pr = [r for r in b.fetchall()[0][0]["rooms"] if r["name"] == "Pricing"][0]
    check("the debrief reads the room's question and its one answer",
          pr["asked"]["prompt"] == "Which price first?" and pr["asked"]["by"] == "room" and pr["answer"]["choice"] == 2 and pr["each"] is None)
    # Asked of each person: everyone answers in their own name, as in the main call.
    attempt(as_user("ben"), "select public.ask_rooms(%s, %s, 'each')", (ss, rq))
    check("asked of each person, the room gives no one answer", not attempt(as_user("bea"), answer, (rm_a, json.dumps({"choice": 1}))) and "Each person" in last_reason[0])
    attempt(as_user("bea"), "insert into public.live_answers (check_id, cohort_id, user_id, choice) values (%s, %s, %s, 1)", (rq, cc, people["bea"]))
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    pr = [r for r in b.fetchall()[0][0]["rooms"] if r["name"] == "Pricing"][0]
    check("and the debrief reads each person's answer, with no names",
          pr["each"] == [{"body": None, "choice": 1, "value": None}] and "user_id" not in json.dumps(pr["each"]))
    su.execute("reset role")
    check("the table refuses a question from another cohort",
          not attempt(su, "update public.groups set room_check = (select id from public.live_checks where cohort_id <> %s limit 1), answer_by = 'room' where id = %s", (cc, rm_a)))
    # As many messages as a room wants, up to the 50 a thread keeps.
    for i in range(48):
        attempt(as_user("bea"), say, (rm_a, "Message %d" % i))
    check("a thread keeps at most 50 messages", not attempt(as_user("bea"), say, (rm_a, "One more")) and "50" in last_reason[0])
    check("a reply counts toward them too", not attempt(as_user("ben"), reply, (rm_a, "One more")))
    su.execute("reset role")
    su.execute("update public.live_signals set cleared_at = now() where id = %s", (rm_sig,))
    check("after the call back the room's answer is set", not attempt(as_user("gus"), answer, (rm_b, json.dumps({"body": "Late"}))) and "called back" in last_reason[0])
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    check("a closed room takes no more messages", not attempt(as_user("gus"), say, (rm_b, "Still here?")))
    b = as_user("ben"); b.execute("select count(*) from public.room_posts where group_id in (%s, %s)", (rm_a, rm_b))
    check("and its thread and answers stay for the Rooms report", b.fetchall() == [(53,)])
    attempt(as_user("ben"), "update public.show_state set stage = 'scene', stage_ref = null where session_id = %s returning 1", (ss,))
    su.execute("reset role")
    su.execute("delete from public.live_signals where id = %s", (rm_sig,))
    # Sending content into the rooms (migration 20261209030000; Ben, December
    # 5, 2026: "I'd really like to be able to launch any kind of content into a
    # breakout, including workbooks, boards, or other question types.").
    attempt(as_user("ben"), "select public.launch_breakouts(%s, %s::jsonb, %s::jsonb)", (ss, json.dumps([[people["bea"]], [gid]]), json.dumps(["Pricing", "Onboarding"])))
    su.execute("reset role")
    su.execute("select name, id from public.groups where cohort_id = %s and breakout and ended_at is null", (cc,))
    rm = dict(su.fetchall())
    sa, sb = rm["Pricing"], rm["Onboarding"]
    send = "select public.send_to_rooms(%s, %s::jsonb, %s)"
    site = json.dumps({"kind": "site", "url": "https://example.org/plan", "name": "The plan"})
    check("a learner cannot send to the rooms", not attempt(as_user("bea"), send, (ss, site, None)))
    check("nor a guest", not attempt(as_user("gus"), send, (ss, site, sb)))
    check("nor a leader's agent", not attempt(as_agent("ben"), send, (ss, site, None)))
    check("nor a leader of another cohort", not attempt(as_user("dee"), send, (ss, site, None)))
    check("no one writes a send directly",
          not attempt(as_user("ben"), "insert into public.room_sends (cohort_id, session_id, group_id, kind, ref) values (%s, %s, %s, 'site', '{}')", (cc, ss, sa)))
    check("a leader sends a website to one room", attempt(as_user("ben"), send, (ss, site, sb)) and last_rows == [(1,)])
    slide = json.dumps({"kind": "slide", "title": "Price", "text": "# Price\n\nOne price for everyone?"})
    check("and a slide to every room", attempt(as_user("ben"), send, (ss, slide, None)) and last_rows == [(2,)])
    seen = {}
    for who, room in [("bea", sa), ("bea", sb), ("gus", sb), ("gus", sa), ("ben", sa), ("ben", sb), ("cal", sa), ("dee", sb)]:
        x = as_user(who); x.execute("select kind from public.room_sends where group_id = %s order by created_at, kind", (room,)); seen[who + ":" + ("A" if room == sa else "B")] = [r[0] for r in x.fetchall()]
    check("a room sees only what was sent to it or to every room, and the leaders see all",
          seen == {"bea:A": ["slide"], "bea:B": [], "gus:B": ["site", "slide"], "gus:A": [], "ben:A": ["slide"], "ben:B": ["site", "slide"], "cal:A": [], "dee:B": []})
    su.execute("reset role")
    su.execute("select every from public.room_sends where group_id = %s order by created_at", (sb,))
    check("each room's copy says whether it went to every room", [r[0] for r in su.fetchall()] == [False, True])
    bad = [
        ("a site that is not https", {"kind": "site", "url": "http://example.org"}),
        ("this site itself", {"kind": "site", "url": "https://humanshaped.org/x"}),
        ("GitHub, which refuses frames", {"kind": "site", "url": "https://github.com/a/b"}),
        ("a model not from Ideas at Play", {"kind": "model", "url": "https://example.org/play/x?v=1"}),
        ("an empty slide", {"kind": "slide", "text": "   "}),
        ("a board template that is not ours", {"kind": "board", "template": "Not One"}),
        ("a part from no session of this cohort", {"kind": "board", "part": str(uuid.uuid4())}),
        ("a workbook from no session of this cohort", {"kind": "workbook", "workbook": str(uuid.uuid4())}),
        ("a question asked of no one", {"kind": "question", "check": str(uuid.uuid4()), "by": "all"}),
        ("a question from no session of this cohort", {"kind": "question", "check": str(uuid.uuid4()), "by": "room"}),
        ("a kind there is no part for", {"kind": "video"}),
    ]
    for name, what in bad:
        check("sending %s is refused" % name, not attempt(as_user("ben"), send, (ss, json.dumps(what), None)))
    check("a room that is not open is refused", not attempt(as_user("ben"), send, (ss, site, str(uuid.uuid4()))) and "closed" in last_reason[0])
    model = json.dumps({"kind": "model", "url": "https://ideasatplay.org/play/base-rates?v=3", "name": "Base rates", "use": "lead"})
    attempt(as_user("ben"), send, (ss, model, sa))
    su.execute("select ref->>'use' from public.room_sends where group_id = %s and kind = 'model'", (sa,))
    check("a model is shared or each person's own, never led, in a room", su.fetchall() == [("own",)])
    attempt(as_user("ben"), send, (ss, json.dumps({"kind": "board", "template": "moves", "name": "Write, play, publish"}), None))
    su.execute("select ref from public.room_sends where group_id = %s and kind = 'board'", (sa,))
    check("a board keeps its template", su.fetchall()[0][0] == {"template": "moves", "part": None, "name": "Write, play, publish"})
    su.execute("insert into public.workbooks (cohort_id, session_id, kind, title) values (%s, %s, 'group', 'Our plan') returning id", (cc, ss))
    wbk = su.fetchone()[0]
    check("a leader sends one of the session's workbooks", attempt(as_user("ben"), send, (ss, json.dumps({"kind": "workbook", "workbook": wbk}), sa)))
    su.execute("reset role")
    su.execute("select ref->>'title' from public.room_sends where group_id = %s and kind = 'workbook'", (sa,))
    check("and the room reads its title", su.fetchall() == [("Our plan",)])
    su.execute("insert into public.live_checks (cohort_id, session_id, created_by, kind, prompt, choices) values (%s, %s, %s, 'rank', 'Rank these', array['A', 'B', 'C']) returning id", (cc, ss, people["ben"]))
    sq = su.fetchone()[0]
    check("a question sent to one room becomes that room's question, asked as the leader chose",
          attempt(as_user("ben"), send, (ss, json.dumps({"kind": "question", "check": sq, "by": "room"}), sa)))
    su.execute("reset role")
    su.execute("select name, room_check::text, answer_by from public.groups where id in (%s, %s) order by name", (sa, sb))
    check("and only that room's", su.fetchall() == [("Onboarding", None, None), ("Pricing", sq, "room")])
    su.execute("delete from public.live_signals where cohort_id = %s and kind in ('rooms', 'together')", (cc,))
    su.execute("insert into public.live_signals (cohort_id, session_id, created_by, kind, ends_at) values (%s, %s, %s, 'rooms', now() + interval '10 minutes') returning id", (cc, ss, people["ben"]))
    sg = su.fetchone()[0]
    check("the room answers it the way it was asked", attempt(as_user("bea"), answer, (sa, json.dumps({"value": [2, 1, 3]}))))
    check("and the other room cannot", not attempt(as_user("gus"), answer, (sa, json.dumps({"value": [1, 2, 3]}))))
    b = as_user("ben"); b.execute("select check_id::text, value from public.room_posts where group_id = %s and kind = 'answer' and check_id is not null", (sa,))
    check("its answer comes back to the leader as a row for that question", b.fetchall() == [(sq, [2, 1, 3])])
    # Rooms only (migration 20261209040000; Ben, December 9, 2026, multiple
    # choice: "Rooms only"): a question written to send into the rooms is
    # never the main call's. ora is in the cohort and in neither room.
    ora = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into auth.users (id, raw_user_meta_data) values (%s, '{\"user_name\": \"ora\", \"provider_id\": \"717171\"}')", (ora,))
    people["ora"] = ora
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cc, ora))
    ok = attempt(as_user("ben"), "insert into public.live_checks (cohort_id, session_id, created_by, kind, prompt, choices, rooms_only) values (%s, %s, %s, 'choice', 'Only for Pricing?', array['Yes', 'No'], true) returning id", (cc, ss, people["ben"]))
    check("a leader writes a rooms-only question", ok)
    ro = last_rows[0][0]
    check("and sends it to one room, asked of each person",
          attempt(as_user("ben"), send, (ss, json.dumps({"kind": "question", "check": ro, "by": "each"}), sa)))
    sees = {}
    for who in ["ben", "bea", "gus", "ora", "dee"]:
        x = as_user(who); x.execute("select count(*) from public.live_checks where id = %s", (ro,)); sees[who] = x.fetchall()[0][0]
    check("the room it was sent to and the leaders read it; the main call and the other room never do",
          sees == {"ben": 1, "bea": 1, "gus": 0, "ora": 0, "dee": 0})
    x = as_user("ora"); x.execute("select count(*) from public.live_checks where session_id = %s and state = 'open' and rooms_only", (ss,))
    check("so the main call's open questions leave it out", x.fetchall() == [(0,)])
    x = as_user("ora"); x.execute("select count(*) from public.live_checks where session_id = %s and id = %s", (ss, sq))
    check("while a question the session asked, sent to a room too, stays the main call's", x.fetchall() == [(1,)])
    ok = attempt(as_user("bea"), "insert into public.live_answers (check_id, cohort_id, user_id, choice) values (%s, %s, %s, 1) returning id", (ro, cc, people["bea"]))
    check("someone in the room answers it", ok)
    ra = last_rows[0][0]
    attempt(as_user("ben"), "insert into public.show_state (session_id, cohort_id, stage, stage_ref) values (%s, %s, 'answer', %s) on conflict (session_id) do update set stage = 'answer', stage_ref = excluded.stage_ref returning stage", (ss, cc, ra))
    x = as_user("ora"); x.execute("select public.on_stage(%s)", (ss,))
    check("an answer to it put on the main stage shows nothing there", x.fetchall() == [(None,)])
    x = as_user("ben"); x.execute("select public.on_stage(%s)", (ss,))
    check("not even for the leader", x.fetchall() == [(None,)])
    attempt(as_user("ben"), show_rooms, (ss, cc))
    x = as_user("ora"); x.execute("select public.on_stage(%s)", (ss,))
    pr = [r for r in x.fetchall()[0][0]["rooms"] if r["name"] == "Pricing"][0]
    check("the debrief still shows it under the room that answered, with its answers",
          pr["asked"]["prompt"] == "Only for Pricing?" and pr["each"] == [{"body": None, "choice": 1, "value": None}])
    attempt(as_user("ben"), "update public.show_state set stage = 'scene', stage_ref = null where session_id = %s returning 1", (ss,))
    # A shared model's state travels on the room's own private channel.
    topic_a, topic_b = "room-model:" + str(sa), "room-model:" + str(sb)
    check("someone in a room hears its model's channel", can_listen("bea", topic_a))
    check("and sends on it", can_send(as_user("bea"), topic_a))
    check("a guest in the other room hears its own", can_listen("gus", topic_b))
    check("but not this room's", not can_listen("gus", topic_a))
    check("nor sends on it", not can_send(as_user("gus"), topic_a))
    check("a leader hears every room's", can_listen("ben", topic_a) and can_listen("ben", topic_b))
    check("someone outside the cohort hears none", not can_listen("dee", topic_a))
    check("an agent sends on none", not can_send(as_agent("bea"), topic_a))
    su.execute("reset role")
    su.execute("delete from public.live_signals where id = %s", (sg,))
    attempt(as_user("ben"), "select public.end_breakouts(%s)", (cc,))
    check("an ended room takes nothing more", not attempt(as_user("ben"), send, (ss, site, sa)))
    check("and sending to every room says none is open", not attempt(as_user("ben"), send, (ss, site, None)) and "No breakout rooms" in last_reason[0])
    b = as_user("bea"); b.execute("select count(*) from public.room_sends where group_id = %s", (sa,))
    check("what a room was sent stays with it after it ends", b.fetchall() == [(6,)])
    # Matching Meet's participants to members by the Google accounts they tied.
    su.execute("reset role")
    su.execute("insert into auth.identities (user_id, provider, provider_id) values (%s, 'google', 'g-bea-1'), (%s, 'google', 'g-dee-1'), (%s, 'google', 'g-gus-1')",
               (people["bea"], people["dee"], gid))
    gp = "select google_id, user_id::text from public.google_people(%s, %s) order by 1"
    check("a learner cannot ask whose Google accounts are in a call", not attempt(as_user("bea"), gp, (cc, ["g-bea-1"])))
    check("nor can a leader's agent", not attempt(as_agent("ben"), gp, (cc, ["g-bea-1"])))
    check("nor a leader of another cohort", not attempt(as_user("dee"), gp, (cc, ["g-bea-1"])))
    ok = attempt(as_user("ben"), gp, (cc, ["g-bea-1", "g-dee-1", "g-gus-1", "g-nobody"]))
    check("a leader learns which Google accounts are this cohort's people, and nothing about anyone else",
          ok and last_rows == [("g-bea-1", people["bea"]), ("g-gus-1", gid)])
    attempt(as_user("ben"), "select public.tie_call_guest(%s, %s, %s)", (cc, gid, people["bea"]))
    ok = attempt(as_user("ben"), gp, (cc, ["g-gus-1"]))
    check("a guest tied to a member is that member", ok and last_rows == [("g-gus-1", people["bea"])])
    attempt(as_user("ben"), "select public.tie_call_guest(%s, %s, null)", (cc, gid))
    check("at most 300 accounts at once", not attempt(as_user("ben"), gp, (cc, ["x%d" % i for i in range(301)])))
    su.execute("reset role")
    su.execute("delete from auth.identities where provider = 'google' and provider_id in ('g-bea-1', 'g-dee-1', 'g-gus-1')")

    # Two leaders running the same rooms (migration 20261204070000; K1 row
    # 17): one says they are going to a room that asked, and the setup for
    # the next launch is kept with the session, for leaders only.
    ana = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into auth.users (id, raw_user_meta_data) values (%s, '{\"user_name\": \"ana\", \"provider_id\": \"515151\"}')", (ana,))
    people["ana"] = ana
    su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (cc, ana))
    ask = "insert into public.live_requests (cohort_id, session_id, user_id, kind, body, going_by, going_at) values (%s, %s, %s, 'help', 'Pricing', %s, now()) returning id, going_by, going_at"
    ok = attempt(as_user("bea"), ask, (cc, ss, people["bea"], people["ben"]))
    hr = last_rows[0][0] if ok else None
    check("a room's call for help starts with nobody going, whatever it says", ok and last_rows[0][1] is None and last_rows[0][2] is None)
    go = "update public.live_requests set going_by = %s where id = %s returning going_by::text, going_at is not null"
    check("a learner cannot say a leader is going", attempt(as_user("bea"), go, (people["ben"], hr)) and last_rows == [])
    check("a leader's agent cannot say they are going", attempt(as_agent("ana"), go, (ana, hr)) and last_rows == [])
    check("a leader cannot say another leader is going", not attempt(as_user("ben"), go, (ana, hr)) and "Only you" in last_reason[0])
    check("a leader says they are going, on the database's clock", attempt(as_user("ana"), go, (ana, hr)) and last_rows == [(ana, True)])
    seen = {}
    for who in ["ben", "bea"]:
        x = as_user(who); x.execute("select going_by::text from public.live_requests where id = %s", (hr,)); seen[who] = x.fetchall()
    check("the other leader reads who is going", seen["ben"] == [(ana,)])
    check("and so does the room that asked", seen["bea"] == [(ana,)])
    check("the first press wins", not attempt(as_user("ben"), go, (people["ben"], hr)) and "already going" in last_reason[0])
    check("nobody moves when it was said",
          attempt(as_user("ana"), "update public.live_requests set going_at = now() - interval '1 hour' where id = %s returning going_at > now() - interval '1 minute'", (hr,)) and last_rows == [(True,)])
    check("either leader marks it done, and who went stays",
          attempt(as_user("ben"), "update public.live_requests set state = 'done' where id = %s returning going_by::text", (hr,)) and last_rows == [(ana,)])
    su.execute("reset role")
    su.execute("select id from public.sessions where cohort_id <> %s limit 1", (cc,))
    elsewhere = su.fetchone()[0]
    keep = "insert into public.breakout_setups (session_id, cohort_id, setup) values (%s, %s, %s::jsonb) on conflict (session_id) do update set setup = excluded.setup returning updated_by::text"
    setup = json.dumps({"count": 2, "names": ["Pricing", "Onboarding"], "prompts": ["Agree on one price"], "placed": {people["bea"]: 1}, "back": False, "record": True})
    check("a learner cannot keep a breakout setup", not attempt(as_user("bea"), keep, (ss, cc, setup)))
    check("nor a leader of another cohort", not attempt(as_user("dee"), keep, (ss, cc, setup)))
    check("nor a leader's agent", not attempt(as_agent("ben"), keep, (ss, cc, setup)))
    check("a leader keeps the setup with the session, named as who changed it", attempt(as_user("ben"), keep, (ss, cc, setup)) and last_rows == [(people["ben"],)])
    a = as_user("ana"); a.execute("select setup -> 'names', setup -> 'placed' from public.breakout_setups where session_id = %s", (ss,))
    check("the other leader reads the same setup", a.fetchall() == [(["Pricing", "Onboarding"], {people["bea"]: 1})])
    check("and changes it", attempt(as_user("ana"), keep, (ss, cc, json.dumps({"count": 3}))) and last_rows == [(ana,)])
    b = as_user("bea"); b.execute("select count(*) from public.breakout_setups where session_id = %s", (ss,))
    check("a learner never reads a setup", b.fetchall() == [(0,)])
    check("a setup cannot be filed under another cohort's session", not attempt(as_user("ben"), keep, (elsewhere, cc, setup)))
    check("a setup is an object", not attempt(as_user("ben"), keep, (ss, cc, "[]")))
    check("nobody writes who changed it",
          attempt(as_user("ana"), "update public.breakout_setups set updated_by = %s where session_id = %s returning updated_by::text", (people["ben"], ss)) and last_rows == [(ana,)])
    check("a leader who went to a room and changed the setup can still delete their account", attempt(as_user("ana"), "select public.delete_my_account()"))
    su.execute("reset role")
    su.execute("select (select updated_by from public.breakout_setups where session_id = %s), (select going_by from public.live_requests where id = %s), (select going_at is not null from public.live_requests where id = %s)", (ss, hr, hr))
    check("the setup and the call stay, with no name", su.fetchall() == [(None, None, True)])

    # A learner's saved model copy, read by leaders like workbook answers
    # (migrations 20261203060000 and 20261203080000; Ben: "Yes, like workbooks").
    su.execute("reset role")
    su.execute("select private.leaders_read_model_copies()")
    check("the leaders-read switch is on", su.fetchall() == [(True,)])
    mc_value = json.dumps({"slug": "praise-or-yell-5ad08e", "v": 4, "state": {"step": 3}})
    mc_ins = "insert into public.model_copies (cohort_id, user_id, slug, v, session_id, value) values (%s, %s, 'praise-or-yell-5ad08e', 4, %s, %s::jsonb) returning user_id"
    check("a learner saves their own copy", attempt(as_user("bea"), mc_ins, (cc, people["bea"], ss, mc_value)))
    check("a leader cannot save one for a learner", not attempt(as_user("ben"), mc_ins, (cc, people["bea"], ss, mc_value)))
    x = as_user("ben"); x.execute("select value -> 'state' ->> 'step' from public.model_copies where cohort_id = %s and user_id = %s", (cc, people["bea"]))
    check("a leader of the cohort reads it", x.fetchall() == [("3",)])
    check("a leader cannot change it",
          attempt(as_user("ben"), "update public.model_copies set value = jsonb_set(value, '{state,step}', '9') where cohort_id = %s and user_id = %s returning slug", (cc, people["bea"])) and last_rows == [])
    check("or remove it",
          attempt(as_user("ben"), "delete from public.model_copies where cohort_id = %s and user_id = %s returning slug", (cc, people["bea"])) and last_rows == [])
    d = as_user("dee"); d.execute("select count(*) from public.model_copies where cohort_id = %s", (cc,))
    check("someone outside the cohort reads no copy", d.fetchall() == [(0,)])
    b = as_user("bea"); b.execute("select value -> 'state' ->> 'step' from public.model_copies where cohort_id = %s and user_id = %s", (cc, people["bea"]))
    check("the learner's copy is as they left it", b.fetchall() == [("3",)])
    su.execute("reset role")
    su.execute("delete from public.model_copies where cohort_id = %s", (cc,))

    # A session runs again in any call (migration 20261110010000).
    c2, s2, rid = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into auth.users (id, raw_app_meta_data) values (%s, '{}')", (rid,))
    people["rex"] = rid
    su.execute("reset role")
    su.execute("insert into public.cohorts (id, slug, title, status, created_by) values (%s, 'other-run', 'Other', 'running', %s)", (c2, people["dee"]))
    su.execute("insert into public.sessions (id, cohort_id, number, meet_url) values (%s, %s, 1, 'https://meet.google.com/oth-othr-oth')", (s2, c2))
    check("a learner cannot run a session in a call", not attempt(as_user("bea"), "select public.run_in_call('run-runn-run', %s)", (ss,)))
    check("a leader runs one of their sessions in any call", attempt(as_user("ben"), "select public.run_in_call('run-runn-run', %s)", (ss,)))
    a = as_user(None); a.execute("select public.is_cohort_call('run-runn-run')")
    check("that call is now the cohort's", a.fetchall() == [(True,)])
    r = as_user("rex"); r.execute("select public.join_call('run-runn-run', 'Rex')")
    check("someone in that call joins the cohort as a guest", str(r.fetchall()[0][0]) == cc)
    b = as_user("bea"); b.execute("select session_id::text from public.call_runs where code = 'run-runn-run'")
    check("a learner sees which session the call is running", b.fetchall() == [(ss,)])
    d = as_user("dee"); d.execute("select count(*) from public.call_runs where code = 'run-runn-run'")
    check("someone outside the cohort does not", d.fetchall() == [(0,)])
    check("a call that is another cohort's own is refused", not attempt(as_user("ben"), "select public.run_in_call('oth-othr-oth', %s)", (ss,)))
    check("a leader cannot run another cohort's session", not attempt(as_user("ben"), "select public.run_in_call('new-neww-new', %s)", (s2,)))
    check("a call running one cohort's session is refused to another", not attempt(as_user("dee"), "select public.run_in_call('run-runn-run', %s)", (s2,)))
    check("a learner cannot stop a run", not attempt(as_user("bea"), "select public.stop_call_run('run-runn-run')"))
    su.execute("reset role")
    su.execute("select count(*) from public.call_runs where code = 'run-runn-run'")
    check("and it is still running", su.fetchall() == [(1,)])
    check("a leader stops it", attempt(as_user("ben"), "select public.stop_call_run('run-runn-run')"))
    a = as_user(None); a.execute("select public.is_cohort_call('run-runn-run')")
    check("and the call is no one's again", a.fetchall() == [(False,)])
    su.execute("reset role")
    su.execute("insert into public.call_runs (code, cohort_id, session_id, ends_at) values ('old-oldd-old', %s, %s, now() - interval '1 minute')", (cc, ss))
    a = as_user(None); a.execute("select public.is_cohort_call('old-oldd-old')")
    check("a run past its three hours is over", a.fetchall() == [(False,)])

    # A draft cohort's session runs in a call its leader chooses (migration 20261111080000).
    c3, s3 = str(uuid.uuid4()), str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into public.cohorts (id, slug, title, status, created_by) values (%s, 'draft-run', 'Draft', 'draft', %s)", (c3, people["ben"]))
    su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s) on conflict do nothing", (c3, people["ben"]))
    su.execute("insert into public.sessions (id, cohort_id, number, meet_url) values (%s, %s, 1, 'https://meet.google.com/dft-sked-dft')", (s3, c3))
    a = as_user(None); a.execute("select public.is_cohort_call('dft-sked-dft')")
    check("a draft cohort's own link does not make a call its", a.fetchall() == [(False,)])
    check("a leader runs a draft cohort's session in a call", attempt(as_user("ben"), "select public.run_in_call('drf-draf-drf', %s)", (s3,)))
    l = as_user("ben"); l.execute("select public.is_cohort_call('drf-draf-drf')")
    check("and the call follows it for its leader", l.fetchall() == [(True,)])
    a = as_user(None); a.execute("select public.is_cohort_call('drf-draf-drf')")
    check("but for no one else, since a draft is its leaders' alone", a.fetchall() == [(False,)])
    r = as_user("rex"); r.execute("select public.join_call('drf-draf-drf', 'Rex')")
    check("so no one in that call becomes the draft's guest", r.fetchall() == [(None,)])
    check("another cohort's leader cannot take that call", not attempt(as_user("dee"), "select public.run_in_call('drf-draf-drf', %s)", (s2,)))
    check("the same leader switches the call to another cohort they lead", attempt(as_user("ben"), "select public.run_in_call('drf-draf-drf', %s)", (ss,)))
    su.execute("reset role")
    su.execute("select cohort_id::text from public.call_runs where code = 'drf-draf-drf'")
    check("and the call has one run, the new one", su.fetchall() == [(cc,)])
    su.execute("delete from public.call_runs where code = 'drf-draf-drf'")

    # A cohort of any shape (migration 20261111010000).
    check("a leader makes a custom cohort's session on any date, with what comes before it",
          attempt(as_user("ben"), "insert into public.sessions (cohort_id, number, title, starts_at, before, readings) values (%s, 7, 'Creativity', now() + interval '2 days', 'Read this first.', '[{\"title\": \"A reading\", \"url\": \"https://example.com\"}]'::jsonb) returning id", (cc,)))
    new_s = last_rows[0][0]
    check("a leader sets the cohort's schedule to custom", attempt(as_user("ben"), "update public.cohorts set schedule = 'custom' where id = %s", (cc,)))
    check("a schedule that is neither is refused", not attempt(as_user("ben"), "update public.cohorts set schedule = 'monthly' where id = %s", (cc,)))
    check("a learner cannot add a session", not attempt(as_user("bea"), "insert into public.sessions (cohort_id, number) values (%s, 8)", (cc,)))
    check("an empty session can be removed", attempt(as_user("ben"), "delete from public.sessions where id = %s", (new_s,)))
    check("a session with people's answers stays", not attempt(as_user("ben"), "delete from public.sessions where id = %s", (ss,)))
    su.execute("reset role")
    su.execute("select count(*) from public.sessions where id = %s", (ss,))
    check("and it is still there", su.fetchall() == [(1,)])

    # Courses from Course Builder (migration 20261111020000).
    good = json.dumps({"feature": "quiet", "show": {"url": "https://example.com/a.pdf", "name": "A file"}})
    check("a presenter part can feature someone quiet and show a document",
          attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 50, 'presenter', 'Feature', 5, %s::jsonb) returning id", (cc, ss, good)))
    pres = last_rows[0][0]
    rooms = json.dumps({"groups": 6, "sorting": "random", "group_docs": [{"name": "Group 1", "url": "https://docs.google.com/document/d/x/"}]})
    check("a breakout part keeps its groups, sorting, and a document per group",
          attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 51, 'rooms', 'Rooms', 10, %s::jsonb)", (cc, ss, rooms)))
    # Workbooks (migration 20261111050000).
    wb_blocks = json.dumps([{"key": "b1", "type": "free", "text": "Why?"}, {"key": "b2", "type": "choice", "text": "Pick", "choices": ["A", "B"]}])
    check("a leader adds an individual workbook to a session",
          attempt(as_user("ben"), "insert into public.workbooks (cohort_id, session_id, title, blocks) values (%s, %s, 'Pre-class', %s::jsonb) returning id", (cc, ss, wb_blocks)))
    wbi = last_rows[0][0]
    check("a learner cannot add a workbook", not attempt(as_user("bea"), "insert into public.workbooks (cohort_id, session_id, title) values (%s, %s, 'Mine')", (cc, ss)))
    b = as_user("bea"); b.execute("select count(*) from public.workbooks where id = %s", (wbi,))
    check("a learner reads the workbook", b.fetchall() == [(1,)])
    check("a learner answers their own", attempt(as_user("bea"), "insert into public.workbook_answers (workbook_id, cohort_id, user_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"Because\"}')", (wbi, cc, people["bea"])))
    check("and changes it, saving the way the page does", attempt(as_user("bea"), "insert into public.workbook_answers (workbook_id, cohort_id, user_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"Because it matters\"}') on conflict (workbook_id, user_id, block) do update set value = excluded.value", (wbi, cc, people["bea"])))
    check("a learner cannot answer for someone else", not attempt(as_user("bea"), "insert into public.workbook_answers (workbook_id, cohort_id, user_id, block, value) values (%s, %s, %s, 'b1', '{}')", (wbi, cc, people["ben"])))
    check("an individual workbook is not answered by a room", not attempt(as_user("ben"), "insert into public.workbook_answers (workbook_id, cohort_id, group_id, block, value) values (%s, %s, (select id from public.groups where cohort_id = %s limit 1), 'b1', '{}')", (wbi, cc, cc)))
    l = as_user("ben"); l.execute("select value->>'text' from public.workbook_answers where workbook_id = %s", (wbi,))
    check("a leader reads everyone's answers", l.fetchall() == [("Because it matters",)])
    d = as_user("dee"); d.execute("select count(*) from public.workbook_answers where workbook_id = %s", (wbi,))
    check("someone outside the cohort reads none", d.fetchall() == [(0,)])
    # A workbook's images (migration 20261111090000).
    img = "%s/%s/i1.png" % (cc, wbi)
    b = as_user("bea"); b.execute("select private.can_read_workbook_file(%s), private.can_change_workbook_file(%s)", (img, img))
    check("a learner reads the workbook's images but cannot change them", b.fetchall() == [(True, False)])
    l = as_user("ben"); l.execute("select private.can_change_workbook_file(%s), private.can_change_workbook_file(%s), private.can_change_workbook_file(%s)", (img, "%s/%s/../x.png" % (cc, wbi), "%s/%s/i1.png" % (str(uuid.uuid4()), wbi)))
    check("a leader adds them, only by the image names, and only in the workbook's cohort", l.fetchall() == [(True, False, False)])
    d = as_user("dee"); d.execute("select private.can_read_workbook_file(%s)", (img,))
    check("someone outside the cohort cannot read them", d.fetchall() == [(False,)])
    # Leaving takes a person's own workbook answers (migration 20261111120000).
    wil = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into auth.users (id, raw_app_meta_data) values (%s, '{}')", (wil,))
    people["wil"] = wil
    as_system()
    su.execute("insert into auth.identities (user_id, provider, provider_id, identity_data) values (%s, 'github', '778', %s)",
               (wil, json.dumps({"user_name": "wil-gh", "provider_id": "778"})))
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (cc, wil))
    attempt(as_user("wil"), "insert into public.workbook_answers (workbook_id, cohort_id, user_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"Mine\"}')", (wbi, cc, wil))
    w = as_user("wil"); w.execute("select public.leave_cohort(%s)", (cc,))
    su.execute("reset role")
    su.execute("select count(*) from public.workbook_answers where user_id = %s", (wil,))
    check("leaving a cohort takes your own workbook answers", su.fetchall() == [(0,)])
    check("a session with workbook answers stays", not attempt(as_user("ben"), "delete from public.sessions where id = %s", (ss,)))
    gid2 = str(uuid.uuid4())
    su.execute("reset role")
    su.execute("insert into public.groups (id, cohort_id, name) values (%s, %s, 'Room 1')", (gid2, cc))
    su.execute("insert into public.group_members (group_id, user_id) values (%s, %s)", (gid2, people["bea"]))
    check("a leader adds a group workbook", attempt(as_user("ben"), "insert into public.workbooks (cohort_id, session_id, kind, title) values (%s, %s, 'group', 'Group task') returning id", (cc, ss)))
    wbg = last_rows[0][0]
    check("a room's member answers for the room", attempt(as_user("bea"), "insert into public.workbook_answers (workbook_id, cohort_id, group_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"Ours\"}')", (wbg, cc, gid2)))
    check("and a room's answer saves the way the page does", attempt(as_user("bea"), "insert into public.workbook_answers (workbook_id, cohort_id, group_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"Ours, better\"}') on conflict (workbook_id, group_id, block) do update set value = excluded.value", (wbg, cc, gid2)))
    check("someone not in the room cannot", not attempt(as_user("gus"), "insert into public.workbook_answers (workbook_id, cohort_id, group_id, block, value) values (%s, %s, %s, 'b2', '{}')", (wbg, cc, gid2)))
    g = as_user("gus"); g.execute("select count(*) from public.workbook_answers where workbook_id = %s", (wbg,))
    check("and does not read the room's answers", g.fetchall() == [(0,)])
    check("a breakout part names its group workbooks",
          attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 56, 'rooms', 'With workbooks', 10, jsonb_build_object('workbooks', jsonb_build_array(%s::text)))", (cc, ss, wbg)))
    check("refused: workbooks on a part that is not a breakout",
          not attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 57, 'talk', 'No', 3, jsonb_build_object('workbooks', jsonb_build_array(%s::text)))", (cc, ss, wbg)))
    # Every kind of part, in a cohort session (migration 20261221010000).
    ins = "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, body, config) values (%s, %s, %s, %s, 'New', 5, %s, %s::jsonb) returning id"
    new_parts = [("vote", None, {"prompt": "What should we try next?"}), ("site", None, {"show": {"url": "https://example.org/a", "name": "A site"}}),
                 ("model", None, {"show": {"url": "https://ideasatplay.org/play/the-balance-point?v=2", "name": "A model"}, "use": "together"}),
                 ("card", "Pair up and compare your first drafts", {}), ("clock", None, {}), ("workbook", None, {"workbooks": [wbg]})]
    for i, (k, body, conf) in enumerate(new_parts):
        check("a leader adds a %s part to a cohort session" % k, attempt(as_user("ben"), ins, (cc, ss, 70 + i, k, body, json.dumps(conf))))
    for kind, conf, why in [("bogus", {}, "a kind it does not know"), ("vote", {"options": ["a", "b"]}, "choices on Propose and vote"),
                            ("site", {"prompt": "x"}, "a prompt on a website"), ("clock", {"video": "https://example.org/v"}, "a video on a timer"),
                            ("model", {"use": "nobody"}, "a model used some other way"), ("talk", {"use": "own"}, "how a model is used, on a talk"),
                            ("workbook", {"workbooks": [wbg, wbg]}, "two workbooks on one part"), ("workbook", {"workbooks": ["not-an-id"]}, "a workbook that is not an id"),
                            ("site", {"show": {"url": "http://example.org"}}, "a website that is not https"), ("card", {"workbooks": [wbg]}, "workbooks on instructions")]:
        check("refused: " + why, not attempt(as_user("ben"), ins, (cc, ss, 80, kind, None, json.dumps(conf))))
    check("a plain session of the old kinds is unchanged: a talk, a question, rooms, a break, a video, writing, and showing work",
          all(attempt(as_user("ben"), ins, (cc, ss, 90 + i, k, None, json.dumps(c))) for i, (k, c) in enumerate([
              ("talk", {}), ("question", {"prompt": "Why?", "kind": "short"}), ("rooms", {"prompt": "Compare", "groups": 3}), ("break", {}),
              ("video", {"video": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}), ("reflection", {"prompt": "What next?"}), ("presenter", {"prompt": "Show it"})])))
    check("refused still: a talk with a breakout's workbooks", not attempt(as_user("ben"), ins, (cc, ss, 99, "talk", None, json.dumps({"workbooks": [wbg]}))))
    check("a deck of 42,000 characters is kept", attempt(as_user("ben"), "update public.scenes set slides = repeat('a', 42000) where id = %s returning id", (pres,)))
    check("a deck of 42,001 is refused", not attempt(as_user("ben"), "update public.scenes set slides = repeat('a', 42001) where id = %s", (pres,)))
    check("a learner reads the new parts, and the old", (lambda c: (c.execute("select count(*) from public.scenes where session_id = %s and kind in ('vote', 'site', 'model', 'card', 'clock', 'workbook')", (ss,)), c.fetchone()[0] == 6)[1])(as_user("bea")))
    check("a learner cannot add one", not attempt(as_user("bea"), ins, (cc, ss, 100, "card", "Hi", "{}")))
    check("a learner cannot change one", (lambda c: (attempt(c, "update public.scenes set title = 'Mine' where session_id = %s and kind = 'card' returning id", (ss,)) and last_rows == []))(as_user("bea")))
    check("someone outside the cohort reads none of them", (lambda c: (c.execute("select count(*) from public.scenes where session_id = %s and kind in ('vote', 'site', 'model', 'card', 'clock', 'workbook')", (ss,)), c.fetchone()[0] == 0)[1])(as_user("dee")))
    check("and a learner still reads no leader's notes on any part", (lambda c: (c.execute("select count(*) from public.scene_notes where cohort_id = %s", (cc,)), c.fetchone()[0] == 0)[1])(as_user("bea")))
    su.execute("reset role")
    su.execute("delete from public.scenes where session_id = %s and position >= 70", (ss,))
    # Featuring several, a room, and one answer on the stage (migration 20261111070000).
    # Running the session in a call (run_in_call, above) clears its stage row on purpose; these checks need one.
    su.execute("reset role")
    su.execute("insert into public.show_state (session_id, cohort_id, stage) values (%s, %s, 'scene') on conflict (session_id) do nothing", (ss, cc))
    check("a leader features two people at once",
          attempt(as_user("ben"), "update public.show_state set stage = 'people', stage_ref = null, featured = array[%s, %s]::uuid[] where session_id = %s", (people["bea"], gid, ss)))
    su.execute("reset role")
    su.execute("select detail from public.session_events where session_id = %s and kind = 'stage' order by id desc limit 1", (ss,))
    check("and both are kept for the next pick", su.fetchall() == [("people:" + people["bea"] + "," + gid,)])
    check("someone outside the cohort cannot be among them",
          not attempt(as_user("ben"), "update public.show_state set stage = 'people', featured = array[%s]::uuid[] where session_id = %s", (people["dee"], ss)))
    check("a leader puts a room on the stage", attempt(as_user("ben"), "update public.show_state set stage = 'room', stage_ref = %s, featured = null where session_id = %s", (gid2, ss)))
    b = as_user("bea"); b.execute("select public.on_stage(%s) -> 'name', jsonb_array_length(public.on_stage(%s) -> 'answers')", (ss, ss))
    check("everyone in the cohort sees the room and its workbook answers", b.fetchall() == [("Room 1", 1)])
    d = as_user("dee"); d.execute("select public.on_stage(%s)", (ss,))
    check("someone outside the cohort sees nothing", d.fetchall() == [(None,)])
    su.execute("reset role")
    su.execute("select id from public.live_answers where check_id = %s limit 1", (kk,))
    ans = su.fetchall()[0][0]
    check("a leader puts one written answer on the stage", attempt(as_user("ben"), "update public.show_state set stage = 'answer', stage_ref = %s, named = false where session_id = %s", (ans, ss)))
    g = as_user("gus"); g.execute("select public.on_stage(%s) ->> 'text', public.on_stage(%s) ->> 'who'", (ss, ss))
    check("everyone sees its words without a name", g.fetchall() == [("mine", None)])
    attempt(as_user("ben"), "update public.show_state set named = true where session_id = %s", (ss,))
    g = as_user("gus"); g.execute("select public.on_stage(%s) ->> 'who' is not null", (ss,))
    check("and the name once the leader shows it", g.fetchall() == [(True,)])
    # Any kind of answer on the stage (migration 20261204110000; ADDON-DESIGN.md,
    # Pick for discussion, rule 3): one person's dots, unnamed until shown.
    su.execute("reset role")
    su.execute("insert into public.live_checks (cohort_id, session_id, created_by, kind, prompt, points) values (%s, %s, %s, 'dot', 'Where is the bug?', 2) returning id", (cc, ss, people["ben"]))
    k_pick = su.fetchone()[0]
    su.execute("insert into public.live_answers (check_id, cohort_id, user_id, value) values (%s, %s, %s, '[{\"x\": 0.25, \"y\": 0.5}]'::jsonb) returning id", (k_pick, cc, gid))
    a_pick = su.fetchone()[0]
    check("a leader puts one person's dots on the stage", attempt(as_user("ben"), "update public.show_state set stage = 'answer', stage_ref = %s, named = false where session_id = %s", (a_pick, ss)))
    b = as_user("bea"); b.execute("select public.on_stage(%s)", (ss,))
    out = b.fetchall()[0][0]
    check("everyone in the cohort reads its question's kind and the dots, with no name",
          out.get("qkind") == "dot" and out.get("points") == 2 and out.get("check") == str(k_pick) and out.get("value") == [{"x": 0.25, "y": 0.5}] and out.get("who") is None)
    d = as_user("dee"); d.execute("select public.on_stage(%s)", (ss,))
    check("someone outside the cohort reads nothing of it", d.fetchall() == [(None,)])
    su.execute("reset role")
    # A pre-class answer on the stage (migration 20261111100000).
    su.execute("reset role")
    su.execute("select id from public.workbook_answers where workbook_id = %s and user_id = %s", (wbi, people["bea"]))
    work = su.fetchall()[0][0]
    su.execute("select id from public.workbook_answers where group_id is not null limit 1")
    room_work = su.fetchall()[0][0]
    check("a leader puts someone's pre-class answer on the stage", attempt(as_user("ben"), "update public.show_state set stage = 'work', stage_ref = %s, named = false where session_id = %s", (work, ss)))
    g = as_user("gus"); g.execute("select public.on_stage(%s) -> 'value' ->> 'text', public.on_stage(%s) -> 'block' ->> 'text', public.on_stage(%s) ->> 'who'", (ss, ss, ss))
    check("everyone sees the answer and its question without a name", g.fetchall() == [("Because it matters", "Why?", None)])
    attempt(as_user("ben"), "update public.show_state set named = true where session_id = %s", (ss,))
    g = as_user("gus"); g.execute("select public.on_stage(%s) ->> 'who' is not null", (ss,))
    check("and the name once shown", g.fetchall() == [(True,)])
    check("refused: a room's answer as someone's pre-class work", not attempt(as_user("ben"), "update public.show_state set stage = 'work', stage_ref = %s where session_id = %s", (room_work, ss)))
    check("refused: a learner putting work on the stage", not (attempt(as_user("bea"), "update public.show_state set stage = 'work', stage_ref = %s where session_id = %s returning session_id", (work, ss)) and last_rows))
    attempt(as_user("ben"), "update public.show_state set stage = 'scene', stage_ref = null where session_id = %s", (ss,))
    # The course's record, outcomes, and what comes after (migration 20261111100000).
    su.execute("reset role")
    su.execute("insert into public.course_sources (cohort_id, course_ref, export) values (%s, '4335', '{\"records\": []}'::jsonb)", (cc,))
    l = as_user("ben"); l.execute("select course_ref from public.course_sources where cohort_id = %s", (cc,))
    check("a leader reads the course's whole export", l.fetchall() == [("4335",)])
    b = as_user("bea"); b.execute("select count(*) from public.course_sources where cohort_id = %s", (cc,))
    check("a learner does not", b.fetchall() == [(0,)])
    check("no one signed in writes it", not attempt(as_user("ben"), "update public.course_sources set course_ref = 'x' where cohort_id = %s", (cc,)) or (lambda c: (c.execute("select course_ref from public.course_sources where cohort_id = %s", (cc,)), c.fetchall())[1] == [("4335",)])(su))
    check("a leader keeps the cohort's outcomes and a session's after and outcomes",
          attempt(as_user("ben"), "update public.cohorts set outcomes = '[{\"id\": \"cb:1\", \"name\": \"Divergent thinking\"}]'::jsonb where id = %s", (cc,))
          and attempt(as_user("ben"), "update public.sessions set after = 'Write it up.', outcomes = '[\"cb:1\"]'::jsonb where id = %s", (ss,)))
    check("refused: outcomes that are not a list", not attempt(as_user("ben"), "update public.sessions set outcomes = '{}'::jsonb where id = %s", (ss,)))
    check("a learner cannot change them", not attempt(as_user("bea"), "update public.sessions set after = 'x' where id = %s returning id", (ss,)) or last_rows == [])
    check("a part of any kind can say whom and how many to feature",
          attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 58, 'question', 'Q4', 3, '{\"prompt\": \"Why?\", \"kind\": \"short\", \"feature\": \"random\", \"feature_count\": 4}'::jsonb)", (cc, ss)))
    check("refused: featuring more than 8", not attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 59, 'talk', 'T', 3, '{\"feature\": \"random\", \"feature_count\": 9}'::jsonb)", (cc, ss)))
    check("a breakout part keeps how many each group holds",
          attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 54, 'rooms', 'Sized', 10, '{\"groups\": 6, \"group_size\": 8}'::jsonb)", (cc, ss)))
    check("refused: a group of more than 40", not attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 55, 'rooms', 'Too big', 10, '{\"group_size\": 41}'::jsonb)", (cc, ss)))
    check("a question part says whether people see the counts",
          attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 52, 'question', 'Q', 3, '{\"prompt\": \"Why?\", \"kind\": \"short\", \"show_tally\": false}'::jsonb)", (cc, ss)))
    check("a part can point at an earlier part's answers",
          attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 53, 'talk', 'Results', 3, jsonb_build_object('results_of', %s::text))", (cc, ss, pres)))
    for bad, why in [('{"feature": "loudest"}', "a feature that is not one of the four"), ('{"show": {"url": "http://x.com"}}', "a document that is not https"),
                     ('{"show": {"url": "https://x.com", "extra": 1}}', "a document with anything else in it"), ('{"groups": 41}', "more than 40 groups")]:
        kind = 'rooms' if 'groups' in bad else 'presenter'
        check("refused: " + why, not attempt(as_user("ben"), "insert into public.scenes (cohort_id, session_id, position, kind, title, minutes, config) values (%s, %s, 60, %s, 'Bad', 3, %s::jsonb)", (cc, ss, kind, bad)))
    su.execute("reset role")
    su.execute("insert into public.course_imports (created_by, nonce) values (%s, %s) returning id", (people["ben"], "a" * 32))
    imp = su.fetchall()[0][0]
    b = as_user("ben"); b.execute("select count(*) from public.course_imports where id = %s", (imp,))
    check("a leader reads their own import", b.fetchall() == [(1,)])
    d = as_user("dee"); d.execute("select count(*) from public.course_imports where id = %s", (imp,))
    check("no one else does", d.fetchall() == [(0,)])
    check("no one signed in writes an import", not attempt(as_user("ben"), "insert into public.course_imports (created_by, nonce) values (%s, %s)", (people["ben"], "b" * 32)))

    # The main stage can show a part's document or feature someone (migration 20261111030000).
    check("a leader puts the part's document on the stage",
          attempt(as_user("ben"), "insert into public.show_state (session_id, cohort_id, stage) values (%s, %s, 'doc') on conflict (session_id) do update set stage = 'doc', stage_ref = null", (ss, cc)))
    check("a leader features someone in the cohort",
          attempt(as_user("ben"), "update public.show_state set stage = 'person', stage_ref = %s where session_id = %s", (people["bea"], ss)))
    su.execute("reset role")
    su.execute("select detail from public.session_events where session_id = %s and kind = 'stage' order by id desc limit 1", (ss,))
    check("and who was featured is kept for the next pick", su.fetchall() == [("person:" + people["bea"],)])
    check("someone outside the cohort cannot be featured",
          not attempt(as_user("ben"), "update public.show_state set stage = 'person', stage_ref = %s where session_id = %s", (people["dee"], ss)))
    check("featuring needs someone", not attempt(as_user("ben"), "update public.show_state set stage = 'person', stage_ref = null where session_id = %s", (ss,)))
    attempt(as_user("bea"), "update public.show_state set stage = 'doc', stage_ref = null where session_id = %s returning stage", (ss,))
    check("a learner cannot change the stage", last_rows == [])

    # From the Forum study (migrations 20261112010000 and 20261112020000).
    check("a learner marks a moment", attempt(as_user("bea"), "insert into public.session_marks (cohort_id, session_id) values (%s, %s) returning id", (cc, ss)))
    mark = last_rows[0][0]
    b = as_user("ben"); b.execute("select count(*) from public.session_marks where id = %s", (mark,))
    check("a leader does not see a learner's marks", b.fetchall() == [(0,)])
    check("someone outside the cohort cannot mark it", not attempt(as_user("dee"), "insert into public.session_marks (cohort_id, session_id) values (%s, %s)", (cc, ss)))
    check("a leader writes feedback for a learner", attempt(as_user("ben"), "insert into public.moment_feedback (cohort_id, session_id, learner_id, at_s, body) values (%s, %s, %s, 30, 'You asked first.') returning id", (cc, ss, people["bea"])))
    fb = last_rows[0][0]
    g = as_user("bea"); g.execute("select count(*) from public.moment_feedback where id = %s", (fb,))
    check("a learner does not read a draft", g.fetchall() == [(0,)])
    check("a learner cannot write feedback", not attempt(as_user("bea"), "insert into public.moment_feedback (cohort_id, session_id, learner_id, body) values (%s, %s, %s, 'x')", (cc, ss, people["bea"])))
    check("feedback is only for someone in the cohort", not attempt(as_user("ben"), "insert into public.moment_feedback (cohort_id, session_id, learner_id, body) values (%s, %s, %s, 'x')", (cc, ss, people["dee"])))
    attempt(as_user("ben"), "update public.moment_feedback set shared_at = now(), delivered_at = now() where id = %s returning delivered_at", (fb,))
    check("a leader shares it, but cannot mark it delivered", last_rows == [(None,)])
    g = as_user("bea"); g.execute("select body from public.moment_feedback where id = %s", (fb,))
    check("the learner reads it once shared", g.fetchall() == [("You asked first.",)])
    d = as_user("dee"); d.execute("select count(*) from public.moment_feedback where id = %s", (fb,))
    check("no one else does", d.fetchall() == [(0,)])
    check("shared feedback stays shared", not attempt(as_user("ben"), "update public.moment_feedback set shared_at = null where id = %s", (fb,)))
    check("shared feedback cannot be removed", attempt(as_user("ben"), "delete from public.moment_feedback where id = %s returning id", (fb,)) and last_rows == [])

    # Feedback on a learner's moment, and their one reply (migration 20261204030000).
    as_system()
    su.execute("insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'Because it is theirs.') on conflict (check_id, user_id) do nothing", (kk, cc, people["bea"]))
    su.execute("insert into public.live_queue (cohort_id, session_id, user_id, kind, url, note, state, shown_at) values (%s, %s, %s, 'app', 'https://bea.github.io/garden-swap', 'The new list', 'shown', now()) returning id", (cc, ss, people["bea"]))
    mq = su.fetchone()[0]
    su.execute("insert into public.model_copies (cohort_id, user_id, slug, v, session_id, value) values (%s, %s, 'praise-or-yell-5ad08e', 4, %s, %s::jsonb) on conflict (cohort_id, user_id, slug) do update set session_id = excluded.session_id", (cc, people["bea"], ss, json.dumps({"slug": "praise-or-yell-5ad08e", "v": 4, "state": {}})))
    mf_ins = "insert into public.moment_feedback (cohort_id, session_id, learner_id, moment, body) values (%s, %s, %s, %s, 'You named who it is for.') returning id"
    check("a leader writes feedback on a learner's answer", attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "answer:" + kk)))
    mfa = last_rows[0][0]
    check("on a build they showed", attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "shown:" + str(mq))))
    check("and on a model they saved", attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "model:praise-or-yell-5ad08e")))
    check("never on a moment that is not theirs",
          not attempt(as_user("ben"), mf_ins, (cc, ss, people["ben"], "answer:" + kk)) and "not theirs" in last_reason[0])
    check("nor on a question they did not answer", not attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "answer:" + str(uuid.uuid4()))))
    check("nor on something that is not a moment", not attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "grade:A")))
    check("a note is on a moment or a second", not attempt(as_user("ben"), "insert into public.moment_feedback (cohort_id, session_id, learner_id, body) values (%s, %s, %s, 'x')", (cc, ss, people["bea"])))
    check("an agent cannot write feedback", not attempt(as_agent("ben"), mf_ins, (cc, ss, people["bea"], "answer:" + kk)))
    check("feedback stays with its moment", not attempt(as_user("ben"), "update public.moment_feedback set moment = %s where id = %s", ("model:praise-or-yell-5ad08e", mfa)))
    reply = "insert into public.moment_feedback_replies (feedback_id, body) values (%s, %s) returning created_at"
    check("a learner cannot reply to a draft", not attempt(as_user("bea"), reply, (mfa, "Thank you.")))
    attempt(as_user("ben"), "update public.moment_feedback set shared_at = now() where id = %s returning id", (mfa,))
    check("the learner reads the note on their answer once shared", attempt(as_user("bea"), "select moment from public.moment_feedback where id = %s", (mfa,)) and last_rows == [("answer:" + kk,)])
    check("an agent cannot reply for them", not attempt(as_agent("bea"), reply, (mfa, "Thank you.")))
    check("a leader cannot reply for them", not attempt(as_user("ben"), reply, (mfa, "Thank you.")))
    check("someone else cannot reply", not attempt(as_user("dee"), reply, (mfa, "Thank you.")))
    check("a reply has words", not attempt(as_user("bea"), reply, (mfa, "   ")))
    check("the learner replies once, in their own words", attempt(as_user("bea"), "insert into public.moment_feedback_replies (feedback_id, body, created_at, read_at) values (%s, 'I will ask my sister to try it.', '2020-01-01', now()) returning created_at", (mfa,)))
    check("and the reply's time is the database's", last_rows and last_rows[0][0].year > 2020)
    check("only once", not attempt(as_user("bea"), reply, (mfa, "And again.")))
    check("a reply is not changed",
          attempt(as_user("bea"), "update public.moment_feedback_replies set body = 'x' where feedback_id = %s returning 1", (mfa,)) and last_rows == [])
    check("or taken back",
          attempt(as_user("bea"), "delete from public.moment_feedback_replies where feedback_id = %s returning 1", (mfa,)) and last_rows == [])
    x = as_user("ben"); x.execute("select body from public.moment_feedback_replies where feedback_id = %s", (mfa,))
    check("the cohort's leaders read the reply", x.fetchall() == [("I will ask my sister to try it.",)])
    x = as_user("dee"); x.execute("select count(*) from public.moment_feedback_replies where feedback_id = %s", (mfa,))
    check("no one else does", x.fetchall() == [(0,)])
    # The reply reaches the leader, and each workbook answer is a moment (migration 20261204040000).
    check("a reply arrives unread, whatever the learner sends",
          attempt(as_user("ben"), "select read_at from public.moment_feedback_replies where feedback_id = %s", (mfa,)) and last_rows == [(None,)])
    check("it waits on the home of the leader who wrote the note",
          attempt(as_user("ben"), "select feedback_id, learner_name is not null, moment, question from public.my_unread_replies()") and last_rows == [(mfa, True, "answer:" + kk, "Why?")] or print("   got", last_rows))
    check("and on no one else's", attempt(as_user("dee"), "select count(*) from public.my_unread_replies()") and last_rows == [(0,)])
    as_system()
    su.execute("select kind, token, session_number from public.reminder_events(now() - interval '1 hour') where user_id = %s and kind = 'moment_reply'", (people["ben"],))
    check("the leader's reminders carry it, with the note and its session, never the words", su.fetchall() == [("moment_reply", str(mfa), 1)])
    check("the learner cannot mark it read", attempt(as_user("bea"), "select public.read_moment_reply(%s)", (mfa,)) and last_rows == [(False,)])
    check("nor someone outside", attempt(as_user("dee"), "select public.read_moment_reply(%s)", (mfa,)) and last_rows == [(False,)])
    check("nor the leader's agent", attempt(as_agent("ben"), "select public.read_moment_reply(%s)", (mfa,)) and last_rows == [(False,)])
    check("nor anyone by writing it", attempt(as_user("ben"), "update public.moment_feedback_replies set read_at = now() where feedback_id = %s returning 1", (mfa,)) and last_rows == [])
    check("the leader who wrote the note marks it read by opening it", attempt(as_user("ben"), "select public.read_moment_reply(%s)", (mfa,)) and last_rows == [(True,)])
    check("then it waits no longer", attempt(as_user("ben"), "select count(*) from public.my_unread_replies()") and last_rows == [(0,)])
    as_system()
    su.execute("select count(*) from public.reminder_events(now() - interval '1 hour') where kind = 'moment_reply'")
    check("and no GitHub notice follows a reply already read", su.fetchall() == [(0,)])
    su.execute("select a.id from public.workbook_answers a join public.workbooks w on w.id = a.workbook_id where w.session_id = %s and a.user_id = %s and w.kind = 'individual' limit 1", (ss, people["bea"]))
    wa = str(su.fetchone()[0])
    su.execute("select a.id from public.workbook_answers a join public.workbooks w on w.id = a.workbook_id where w.session_id = %s and a.group_id is not null limit 1", (ss,))
    wroom = str(su.fetchone()[0])
    check("a leader writes feedback on a learner's own workbook answer", attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "workbook:" + wa)))
    check("never on someone else's", not attempt(as_user("ben"), mf_ins, (cc, ss, people["ben"], "workbook:" + wa)) and "not theirs" in last_reason[0])
    check("nor on a room's answer, which is no one learner's", not attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "workbook:" + wroom)))
    check("nor on an answer that is not there", not attempt(as_user("ben"), mf_ins, (cc, ss, people["bea"], "workbook:" + str(uuid.uuid4()))))
    attempt(as_user("ben"), "select id from public.moment_feedback where moment = %s", ("workbook:" + wa,))
    mfw = last_rows[0][0]
    attempt(as_user("ben"), "update public.moment_feedback set shared_at = now() where id = %s returning id", (mfw,))
    attempt(as_user("bea"), reply, (mfw, "I will say why in one line."))
    check("a reply on a workbook answer waits with the workbook's question",
          attempt(as_user("ben"), "select moment, question from public.my_unread_replies()") and last_rows == [("workbook:" + wa, "Why?")] or print("   got", last_rows))
    as_system()
    su.execute("delete from public.moment_feedback where id = %s", (mfa,))
    su.execute("select count(*) from public.moment_feedback_replies where feedback_id = %s", (mfa,))
    check("a reply goes with its note, as when either account is deleted", su.fetchall() == [(0,)])
    su.execute("delete from public.moment_feedback where session_id = %s and moment is not null", (ss,))
    su.execute("delete from public.model_copies where cohort_id = %s", (cc,))
    su.execute("delete from public.live_queue where id = %s", (mq,))
    check("a leader schedules an announcement", attempt(as_user("ben"), "insert into public.cohort_announcements (cohort_id, title, body, send_at, sent_at) values (%s, 'No call Friday', 'Work on your own.', now() + interval '1 day', now()) returning id, sent_at", (cc,)))
    check("and cannot say it was already posted", last_rows[0][1] is None)
    an = last_rows[0][0]
    g = as_user("bea"); g.execute("select count(*) from public.cohort_announcements where id = %s", (an,))
    check("a learner does not see it before it is posted", g.fetchall() == [(0,)])
    check("a learner cannot announce", not attempt(as_user("bea"), "insert into public.cohort_announcements (cohort_id, title, body) values (%s, 'x', 'y')", (cc,)))
    check("a leader puts two apps side by side",
          attempt(as_user("ben"), "update public.show_state set stage = 'apps', stage_ref = null, featured = array[%s, %s]::uuid[] where session_id = %s", (people["bea"], people["ben"], ss)))
    check("only people in the cohort", not attempt(as_user("ben"), "update public.show_state set stage = 'apps', featured = array[%s]::uuid[] where session_id = %s", (people["dee"], ss)))
    check("a session can have no call", attempt(as_user("ben"), "update public.sessions set mode = 'own' where id = %s", (ss,)))
    check("and nothing else", not attempt(as_user("ben"), "update public.sessions set mode = 'maybe' where id = %s", (ss,)))

    # A guest's own app (migration 20261112040000).
    su.execute("reset role")
    su.execute("insert into public.call_guests (cohort_id, user_id, name) values (%s, %s, 'dee') on conflict do nothing", (cc, people["dee"]))
    check("a guest keeps their app's address for the call",
          attempt(as_user("dee"), "select public.set_call_guest_app(%s, 'https://dee.github.io/app/')", (cc,)) and last_rows == [(True,)])
    lead = as_user("ben"); lead.execute("select app_url from public.call_guests where cohort_id = %s and user_id = %s", (cc, people["dee"]))
    check("and a leader reads it", lead.fetchall() == [("https://dee.github.io/app/",)])
    check("someone who is not a guest of that cohort changes nothing",
          attempt(as_user("cal"), "select public.set_call_guest_app(%s, 'https://cal.example/')", (cc,)) and last_rows == [(False,)])
    check("only a full https address", not attempt(as_user("dee"), "select public.set_call_guest_app(%s, 'javascript:alert(1)')", (cc,)))
    check("a guest keeps the check with the address they hold",
          attempt(as_user("dee"), "select public.set_call_guest_app_check(%s, 'https://dee.github.io/app/', 'ok')", (cc,)) and last_rows == [(True,)])
    check("and not with an address they do not hold",
          attempt(as_user("dee"), "select public.set_call_guest_app_check(%s, 'https://else.example/', 'ok')", (cc,)) and last_rows == [(False,)])
    check("a guest's check is one of the frame check's words",
          not attempt(as_user("dee"), "select public.set_call_guest_app_check(%s, 'https://dee.github.io/app/', 'great')", (cc,)))
    attempt(as_user("dee"), "select public.set_call_guest_app(%s, 'https://dee.onrender.com/')", (cc,))
    lead = as_user("ben"); lead.execute("select app_check from public.call_guests where cohort_id = %s and user_id = %s", (cc, people["dee"]))
    check("a guest's new address forgets the old check", lead.fetchall() == [(None,)])
    check("a guest cannot change the rest of their row",
          attempt(as_user("dee"), "update public.call_guests set member_id = %s where user_id = %s returning 1", (people["bea"], people["dee"])) and last_rows == [])

    # Where a learner's panel is (migration 20261209090000; ADDON-DESIGN.md,
    # "See what each learner sees"): each person writes their own row, and only
    # the cohort's leaders read anyone else's.
    place = "insert into public.panel_places (cohort_id, user_id, at, showing) values (%s, %s, %s, %s::jsonb) on conflict (cohort_id, user_id) do update set at = excluded.at, showing = excluded.showing returning at"
    check("a learner keeps where their panel is and what they chose to show",
          attempt(as_user("bea"), place, (cc, people["bea"], "session", '{"route": "tab", "name": "Garden Swap", "asking": true}')) and last_rows == [("session",)])
    check("and changes it", attempt(as_user("bea"), place, (cc, people["bea"], "room:6f1c2a", None)) and last_rows == [("room:6f1c2a",)])
    check("a guest in the call keeps theirs too", attempt(as_user("dee"), place, (cc, people["dee"], "session", '{"route": "screen", "name": "", "asking": false}')))
    check("nobody writes someone else's", not attempt(as_user("dee"), place, (cc, people["bea"], "tools", None)))
    check("nobody outside the cohort writes one", not attempt(as_user("cal"), place, (cc, people["cal"], "session", None)))
    check("a learner's own AI agent cannot write one", not attempt(as_agent("bea"), place, (cc, people["bea"], "session", None)))
    check("a place is one of the panel's own", not attempt(as_user("bea"), place, (cc, people["bea"], "their screen", None)))
    check("and what they show carries no address", not attempt(as_user("bea"), place, (cc, people["bea"], "session", '{"route": "stage", "name": "x", "asking": false, "url": "https://bea.example/"}')))
    check("nor a route the panel does not have", not attempt(as_user("bea"), place, (cc, people["bea"], "session", '{"route": "video", "name": "x", "asking": false}')))
    lead = as_user("ben"); lead.execute("select user_id::text, at from public.panel_places where cohort_id = %s order by at", (cc,))
    check("the cohort's leader reads everyone's", sorted(lead.fetchall()) == sorted([(people["bea"], "room:6f1c2a"), (people["dee"], "session")]))
    g = as_user("dee"); g.execute("select user_id::text from public.panel_places where cohort_id = %s", (cc,))
    check("a guest reads only their own", g.fetchall() == [(people["dee"],)])
    g = as_user("bea"); g.execute("select user_id::text from public.panel_places where cohort_id = %s", (cc,))
    check("a learner reads only their own", g.fetchall() == [(people["bea"],)])
    g = as_user("cal"); g.execute("select count(*) from public.panel_places where cohort_id = %s", (cc,))
    check("someone outside the cohort reads none", g.fetchall() == [(0,)])
    g = as_user(None)
    check("and someone signed out reads nothing", not attempt(g, "select count(*) from public.panel_places") or last_rows == [(0,)])
    check("a learner cannot move their row to another person",
          not attempt(as_user("bea"), "update public.panel_places set user_id = %s where user_id = %s returning 1", (people["dee"], people["bea"])) or last_rows == [])
    check("and can clear their own", attempt(as_user("dee"), "delete from public.panel_places where user_id = %s returning 1", (people["dee"],)) and len(last_rows) == 1)

    # Pictures a deck owns (migration 20261127010000): a cohort's leaders add
    # them in a part's own folder and remove them; anyone in the cohort, a call
    # guest too, reads them; nobody else does anything.
    def pic(cur, sql, path):
        return attempt(cur, sql, ("deck-pictures", path))
    ADD = "insert into storage.objects (bucket_id, name, owner) values (%s, %s, auth.uid())"
    READ = "select name from storage.objects where bucket_id = %s and name = %s"
    DROP = "delete from storage.objects where bucket_id = %s and name = %s returning name"
    good = "%s/%s/abc123def4.webp" % (cc, sc)
    check("a leader adds a picture to a part of their cohort", pic(as_user("ben"), ADD, good))
    check("a learner in that cohort cannot", not pic(as_user("bea"), ADD, "%s/%s/bea12345.webp" % (cc, sc)))
    check("nor can someone outside it", not pic(as_user("cal"), ADD, "%s/%s/cal12345.webp" % (cc, sc)))
    check("nor can a leader's agent", not pic(as_agent("ben"), ADD, "%s/%s/agent1234.webp" % (cc, sc)))
    check("only in a part's folder", not pic(as_user("ben"), ADD, "%s/loose1234.webp" % cc))
    check("only a part of that cohort", not pic(as_user("ben"), ADD, "%s/%s/other1234.webp" % (cc, uuid.uuid4())))
    check("only a plain picture name", not pic(as_user("ben"), ADD, "%s/%s/../x.webp" % (cc, sc)) and not pic(as_user("ben"), ADD, "%s/%s/a.svg" % (cc, sc)))
    check("a learner in the cohort reads it", pic(as_user("bea"), READ, good) and last_rows == [(good,)])
    check("a guest in its call reads it", pic(as_user("dee"), READ, good) and last_rows == [(good,)])
    check("someone outside it reads nothing", pic(as_user("cal"), READ, good) and last_rows == [])
    check("a learner cannot remove it", pic(as_user("bea"), DROP, good) and last_rows == [])
    check("nor can a leader's agent", pic(as_agent("ben"), DROP, good) and last_rows == [])
    check("a leader removes it", pic(as_user("ben"), DROP, good) and last_rows == [(good,)])
    check("nobody adds to the old public bucket any more",
          not attempt(as_user("ben"), "insert into storage.objects (bucket_id, name, owner) values ('slide-pictures', %s, auth.uid())", ("%s/p1.jpg" % cc,)))

    # Another Google account joins a GitHub account (migration 20261112060000).
    def google_account(name, sub):
        as_system()
        uid = new_account(name, {"provider": "google", "providers": ["google"]}, {"name": name, "email": name + "@example.edu"})
        su.execute("insert into auth.identities (user_id, provider, provider_id, identity_data) values (%s, 'google', %s, %s)",
                   (uid, sub, json.dumps({"email": name + "@example.edu"})))
        return uid
    def offer(name):
        return last_rows[0][0] if attempt(as_user(name), "select public.offer_account_merge()") else None
    def users_google(uid):
        su.execute("reset role")
        su.execute("select provider_id from auth.identities where user_id = %s and provider = 'google' order by provider_id", (uid,))
        return [r[0] for r in su.fetchall()]
    def exists_user(uid):
        su.execute("reset role")
        su.execute("select count(*) from auth.users where id = %s", (uid,))
        return su.fetchone()[0] == 1
    gwen = google_account("gwen", "g-gwen")
    check("a GitHub account cannot offer itself to be merged", offer("ben") is None and "already has GitHub" in last_reason[0])
    check("an agent cannot offer an account", not attempt(as_agent("gwen"), "select public.offer_account_merge()"))
    code = offer("gwen")
    check("a new Google-only account offers a code", code is not None)
    check("an account cannot take its own code", not attempt(as_user("gwen"), "select public.accept_account_merge(%s)", (code,)) and "other account" in last_reason[0])
    check("an agent cannot take it either", not attempt(as_agent("ben"), "select public.accept_account_merge(%s)", (code,)))
    before = users_google(people["ben"])
    check("the person's GitHub account takes it", attempt(as_user("ben"), "select public.accept_account_merge(%s)", (code,)) and "gwen@example.edu" in (last_rows[0][0] or []))
    check("and the Google sign-in now leads to that account", users_google(people["ben"]) == sorted(before + ["g-gwen"]) and users_google(gwen) == [])
    check("the empty account is gone", not exists_user(gwen))
    check("a code works once", not attempt(as_user("bea"), "select public.accept_account_merge(%s)", (code,)) and "expired" in last_reason[0])

    gus = google_account("gus", "g-gus")
    code = offer("gus")
    su.execute("reset role")
    su.execute("update private.account_merges set created_at = now() - interval '16 minutes' where code = %s", (code,))
    check("a code older than 15 minutes is refused", not attempt(as_user("ben"), "select public.accept_account_merge(%s)", (code,)) and users_google(gus) == ["g-gus"])

    code = offer("gus")
    su.execute("reset role")
    su.execute("insert into public.role_changes (subject, \"right\", before, after) values (%s, 'teacher', false, false)", (gus,))
    check("an account with something in it gives up its Google sign-in",
          attempt(as_user("bea"), "select public.accept_account_merge(%s)", (code,)) and users_google(people["bea"])[-1:] == ["g-gus"])
    check("and stays, with what it holds", exists_user(gus) and attempt(as_user("ben"), "select 1 from public.role_changes where subject = %s", (gus,)))

    gia = google_account("gia", "g-gia")
    code = offer("gia")
    as_system()
    su.execute("insert into auth.identities (user_id, provider, provider_id, identity_data) values (%s, 'github', '991', %s)",
               (gia, json.dumps({"user_name": "gia-gh", "provider_id": "991"})))
    check("an account that gained GitHub of its own is never merged away",
          not attempt(as_user("ben"), "select public.accept_account_merge(%s)", (code,)) and exists_user(gia) and users_google(gia) == ["g-gia"])

    # ------------------------------------------------------------------
    # Google members, invitation-link cohorts, and merging any two accounts
    # (migrations 20261216010000, 20261216020000, 20261217010000;
    # research/cohorts/GOOGLE-COHORT-DESIGN.md steps 3 to 5).
    # ------------------------------------------------------------------
    as_system()
    def msx(sql, a=()):
        as_system()
        su.execute(sql, a)
    def mkcohort(slug, status="open", listed=True, details=None):
        msx("insert into public.cohorts (slug, title, status, listed, details, created_by, time_zone, schedule) values (%s, %s, %s, %s, %s, %s, 'America/Denver', 'custom') returning id",
                   (slug, slug.upper(), status, listed, json.dumps(details or {}), people["ben"]))
        return su.fetchone()[0]
    def invite_of(cohort):
        msx("select token::text from public.cohort_invites where cohort_id = %s", (cohort,))
        return su.fetchone()[0]
    def enrolled(uid, cohort):
        msx("reset role")
        msx("select status::text from public.enrollments where cohort_id = %s and user_id = %s", (cohort, uid))
        r = su.fetchone()
        return r[0] if r else None

    ina = google_account("ina", "g-ina")
    ivo = google_account("ivo", "g-ivo")
    as_system()
    msx("update auth.identities set identity_data = %s where user_id = %s", (json.dumps({"email": "ivo@gmail.com"}), ivo))
    c_listed = mkcohort("inv-listed")
    c_minerva = mkcohort("inv-minerva", details={"suggest_domain": "minerva.edu"})
    c_link = mkcohort("inv-link", listed=False)
    c_link2 = mkcohort("inv-link-two", listed=False)
    c_draft = mkcohort("inv-draft", status="draft", listed=False)
    c_done = mkcohort("inv-done", status="finished", listed=False)
    t_link, t_link2, t_draft, t_done = invite_of(c_link), invite_of(c_link2), invite_of(c_draft), invite_of(c_done)

    # Step 3: Google alone is enough.
    check("a Google-only account joins an open, listed cohort",
          attempt(as_user("ina"), join, (c_listed, ina)))
    check("a personal Google account joins a cohort that suggests minerva.edu: the suggestion blocks nothing",
          attempt(as_user("ivo"), join, (c_minerva, ivo)))
    as_system()
    as_system()
    msx("select email from public.calendar_contacts where cohort_id = %s and user_id = %s", (c_minerva, ivo))
    check("and its calendar address is the personal Google address they joined with", su.fetchall() == [("ivo@gmail.com",)])
    check("a suggested account is a plain domain",
          not attempt(as_user("ben"), "update public.cohorts set details = '{\"suggest_domain\": \"minerva edu\"}' where id = %s", (c_minerva,))
          and not attempt(as_user("ben"), "update public.cohorts set details = '{\"suggest_domain\": \"a@b.edu\"}' where id = %s", (c_minerva,)))
    check("and a leader can change or clear it",
          attempt(as_user("ben"), "update public.cohorts set details = '{\"suggest_domain\": \"uni.edu\"}' where id = %s returning 1", (c_minerva,)) and len(last_rows) == 1
          and attempt(as_user("ben"), "update public.cohorts set details = '{}' where id = %s returning 1", (c_minerva,)) and len(last_rows) == 1)
    as_system()
    msx("select count(*) from public.cohorts where id not in (select cohort_id from public.cohort_invites)")
    check("every cohort has an invitation link", su.fetchone()[0] == 0)

    # Step 4: an invitation-link cohort.
    check("an unlisted cohort cannot be joined by a plain enrollment, even by one who knows its id",
          not attempt(as_user("ina"), join, (c_link, ina)))
    check("the public never sees an unlisted cohort",
          attempt(as_user(None), "select count(*) from public.cohorts where id in (%s, %s, %s)", (c_link, c_link2, c_listed)) and last_rows == [(1,)])
    check("nor does someone signed in who is not in it",
          attempt(as_user("ina"), "select count(*) from public.cohorts where id in (%s, %s)", (c_link, c_link2)) and last_rows == [(0,)])
    check("and the cohorts page's own list leaves it out",
          attempt(as_user("ina"), "select slug from public.cohorts where slug in ('inv-listed', 'inv-minerva', 'inv-link', 'inv-link-two') order by slug") and last_rows == [("inv-listed",), ("inv-minerva",)])
    check("its leader sees it", attempt(as_user("ben"), "select count(*) from public.cohorts where id = %s", (c_link,)) and last_rows == [(1,)])
    check("only a leader reads the invitation link",
          attempt(as_user("ben"), "select token::text from public.cohort_invites where cohort_id = %s", (c_link,)) and last_rows == [(t_link,)])
    check("not an agent", attempt(as_agent("ben"), "select count(*) from public.cohort_invites") and last_rows == [(0,)])
    check("not a learner", attempt(as_user("ina"), "select count(*) from public.cohort_invites") and last_rows == [(0,)])
    check("not the public", not attempt(as_user(None), "select count(*) from public.cohort_invites") or last_rows == [(0,)])
    check("nobody writes a link by hand",
          attempt(as_user("ben"), "update public.cohort_invites set token = gen_random_uuid() where cohort_id = %s returning 1", (c_link,)) and last_rows == []
          and invite_of(c_link) == t_link)
    wrong = str(uuid.uuid4())
    check("a wrong token never joins", not attempt(as_user("ina"), "select public.join_cohort(%s)", (wrong,)) and "does not work" in last_reason[0])
    check("a missing token never joins", not attempt(as_user("ina"), "select public.join_cohort(null)") and "does not work" in last_reason[0])
    check("another cohort's token does not join this one",
          attempt(as_user("ina"), "select public.join_cohort(%s) ->> 'slug'", (t_link2,)) and last_rows == [("inv-link-two",)] and enrolled(ina, c_link) is None)
    check("signed out, a token joins nothing", not attempt(as_user(None), "select public.join_cohort(%s)", (t_link,)))
    check("an agent cannot join for someone", not attempt(as_agent("ivo"), "select public.join_cohort(%s)", (t_link,)) and enrolled(ivo, c_link) is None)
    check("a draft cohort's link does not join", not attempt(as_user("ina"), "select public.join_cohort(%s)", (t_draft,)) and enrolled(ina, c_draft) is None)
    check("nor a finished cohort's", not attempt(as_user("ina"), "select public.join_cohort(%s)", (t_done,)) and enrolled(ina, c_done) is None)
    check("the right token joins any Google account, personal or school",
          attempt(as_user("ina"), "select public.join_cohort(%s) ->> 'slug'", (t_link,)) and last_rows == [("inv-link",)]
          and attempt(as_user("ivo"), "select public.join_cohort(%s)", (t_link,))
          and enrolled(ina, c_link) == "enrolled" and enrolled(ivo, c_link) == "enrolled")
    as_system()
    as_system()
    msx("select user_id::text, email from public.calendar_contacts where cohort_id = %s order by email", (c_link,))
    check("each is on the calendar at the Google address they joined with", su.fetchall() == sorted([(ina, "ina@example.edu"), (ivo, "ivo@gmail.com")], key=lambda r: r[1]))
    check("joining twice is the same membership", attempt(as_user("ina"), "select public.join_cohort(%s)", (t_link,)) and enrolled(ina, c_link) == "enrolled")
    as_system()
    msx("select count(*) from public.enrollments where cohort_id = %s and user_id = %s", (c_link, ina))
    check("and one row", su.fetchone()[0] == 1)
    check("once in, they see the cohort", attempt(as_user("ina"), "select count(*) from public.cohorts where id = %s", (c_link,)) and last_rows == [(1,)])
    check("someone who left comes back with the link",
          attempt(as_user("ivo"), "select public.leave_cohort(%s)", (c_link,)) and enrolled(ivo, c_link) == "left"
          and attempt(as_user("ivo"), "select public.join_cohort(%s)", (t_link,)) and enrolled(ivo, c_link) == "enrolled")
    as_system()
    msx("select count(*) from public.calendar_contacts where cohort_id = %s and user_id = %s", (c_link, ivo))
    check("with their calendar address again", su.fetchone()[0] == 1)

    # Removing a member (migration 20261222010000).
    rex = google_account("rex", "g-rex")
    msx("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (c_link2, rex))
    msx("insert into public.surveys (cohort_id, title, questions, created_by, sent_at, closes_at) values (%s, 'Out', %s, %s, now() - interval '1 day', now() + interval '6 days') returning id",
        (c_link, json.dumps([{"id": "q", "kind": "open", "prompt": "Anything?"}]), people["ben"]))
    sv_out = su.fetchone()[0]
    msx("insert into public.survey_answers (survey_id, user_id, answers) values (%s, %s, %s)", (sv_out, ivo, json.dumps({"q": {"text": "ivo says"}})))
    msx("insert into public.shares (cohort_id, user_id, kind, url, note) values (%s, %s, 'bring-back', 'https://example.org/ivo', 'ivo shared')", (c_link, ivo))
    msx("insert into public.groups (cohort_id, name) values (%s, 'Trio') returning id", (c_link,))
    g_out = su.fetchone()[0]
    msx("insert into public.group_members (group_id, user_id) values (%s, %s)", (g_out, ivo))
    msx("update public.enrollments set app_name = 'Ivo app' where cohort_id = %s and user_id = %s", (c_link, ivo))
    rm = "select public.remove_member(%s, %s)"
    check("a learner cannot remove another learner", not attempt(as_user("ina"), rm, (c_link, ivo)) and enrolled(ivo, c_link) == "enrolled")
    check("a learner cannot remove a leader", not attempt(as_user("ina"), rm, (c_link, people["ben"])))
    check("a leader of another cohort cannot remove them", not attempt(as_user("rex"), rm, (c_link, ivo)) and enrolled(ivo, c_link) == "enrolled")
    check("a leader's agent cannot remove them", not attempt(as_agent("ben"), rm, (c_link, ivo)) and enrolled(ivo, c_link) == "enrolled")
    check("signed out, no one is removed", not attempt(as_user(None), rm, (c_link, ivo)))
    check("a leader cannot remove themselves this way", not attempt(as_user("ben"), rm, (c_link, people["ben"])))
    msx("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (c_link, rex))
    check("a leader cannot remove a co-leader this way", not attempt(as_user("ben"), rm, (c_link, rex)) and "removed as a leader first" in last_reason[0])
    check("nor someone who is not in the cohort", not attempt(as_user("ben"), rm, (c_link, people["cal"])))
    check("the leader removes a learner and reads what was cleared",
          attempt(as_user("ben"), rm, (c_link, ivo)) and last_rows[0][0]["shares"] == 1 and last_rows[0][0]["groups"] == 1
          and enrolled(ivo, c_link) == "left")
    msx("select count(*) from public.shares where cohort_id = %s and user_id = %s", (c_link, ivo))
    gone_shares = su.fetchone()[0]
    msx("select count(*) from public.group_members where group_id = %s", (g_out,))
    gone_groups = su.fetchone()[0]
    msx("select app_name from public.enrollments where cohort_id = %s and user_id = %s", (c_link, ivo))
    check("what they shared, their group place, and their app fields are gone", gone_shares == 0 and gone_groups == 0 and su.fetchone() == (None,))
    check("they can no longer read the cohort",
          attempt(as_user("ivo"), "select count(*) from public.cohorts where id = %s", (c_link,)) and last_rows == [(0,)]
          and attempt(as_user("ivo"), "select private.in_cohort(%s)", (c_link,)) and last_rows == [(False,)])
    msx("select count(*) from public.survey_answers where survey_id = %s and user_id = %s", (sv_out, ivo))
    check("their survey answer stays", su.fetchone()[0] == 1)
    check("removing the same person twice is refused", not attempt(as_user("ben"), rm, (c_link, ivo)))
    check("they join again with the link, and answering never makes a second row",
          attempt(as_user("ivo"), "select public.join_cohort(%s)", (t_link,)) and enrolled(ivo, c_link) == "enrolled"
          and not attempt(as_user("ivo"), "insert into public.survey_answers (survey_id, user_id, answers) values (%s, %s, '{}')", (sv_out, ivo)))
    msx("select count(*) from public.survey_answers where survey_id = %s and user_id = %s", (sv_out, ivo))
    check("still one answer", su.fetchone()[0] == 1)
    check("a leader following the link is not made a learner",
          attempt(as_user("ben"), "select public.join_cohort(%s)", (t_link,)) and enrolled(people["ben"], c_link) is None)
    check("the join card reads only public facts, with the right token, signed out",
          attempt(as_user(None), "select public.cohort_by_invite(%s)", (t_link,)) and last_rows[0][0]["title"] == "INV-LINK"
          and "id" not in last_rows[0][0] and "created_by" not in last_rows[0][0] and "github_repo" not in last_rows[0][0])
    check("a wrong token reads nothing", attempt(as_user(None), "select public.cohort_by_invite(%s)", (wrong,)) and last_rows == [(None,)])
    check("neither does a draft's", attempt(as_user(None), "select public.cohort_by_invite(%s)", (t_draft,)) and last_rows == [(None,)])
    check("the card carries the suggested account for the page to mark",
          attempt(as_user("ben"), "update public.cohorts set details = '{\"suggest_domain\": \"minerva.edu\"}' where id = %s", (c_link,))
          and attempt(as_user(None), "select public.cohort_by_invite(%s) ->> 'suggest_domain'", (t_link,)) and last_rows == [("minerva.edu",)])
    check("a learner cannot make a new link", not attempt(as_user("ina"), "select public.new_invitation_link(%s)", (c_link,)))
    check("nor a leader's agent", not attempt(as_agent("ben"), "select public.new_invitation_link(%s)", (c_link,)))
    check("a leader makes a new link", attempt(as_user("ben"), "select public.new_invitation_link(%s)::text", (c_link,)) and last_rows[0][0] != t_link)
    new_t = invite_of(c_link)
    check("the old link joins no one and shows nothing",
          not attempt(as_user("dee"), "select public.join_cohort(%s)", (t_link,)) and enrolled(people["dee"], c_link) is None
          and attempt(as_user(None), "select public.cohort_by_invite(%s)", (t_link,)) and last_rows == [(None,)])
    check("the new one joins and shows",
          attempt(as_user(None), "select public.cohort_by_invite(%s) ->> 'slug'", (new_t,)) and last_rows == [("inv-link",)]
          and attempt(as_user("dee"), "select public.join_cohort(%s)", (new_t,)) and enrolled(people["dee"], c_link) == "enrolled")
    check("a listed cohort still joins with no link",
          attempt(as_user("dee"), "insert into public.enrollments (cohort_id, user_id) values (%s, %s) returning 1", (c_listed, people["dee"])))
    check("making a listed cohort unlisted hides it from the public",
          attempt(as_user("ben"), "update public.cohorts set listed = false where id = %s returning 1", (c_listed,)) and len(last_rows) == 1
          and attempt(as_user(None), "select count(*) from public.cohorts where id = %s", (c_listed,)) and last_rows == [(0,)]
          and attempt(as_user("dee"), "select count(*) from public.cohorts where id = %s", (c_listed,)) and last_rows == [(1,)])

    # Step 5: any two accounts merge.
    mia, moe = google_account("mia", "g-mia"), google_account("moe", "g-moe")
    nell, ned = google_account("nell", "g-nell"), google_account("ned", "g-ned")
    zed, ivy = google_account("zed", "g-zed"), google_account("ivy", "g-ivy")
    gh1 = new_account("gh1", {"provider": "github"}, {"user_name": "gh1", "provider_id": "88101"})
    as_system()
    for who, when in ((mia, "2026-01-01"), (moe, "2026-02-01"), (nell, "2026-01-02"), (ned, "2026-02-02"), (zed, "2026-02-03"), (ivy, "2026-02-04")):
        msx("update public.profiles set created_at = %s where id = %s", (when, who))
    cx = mkcohort("merge-x")
    msx("insert into public.sessions (cohort_id, number, title) values (%s, 1, 'One') returning id", (cx,))
    sx = su.fetchone()[0]
    msq = json.dumps([{"id": "can-do", "kind": "open", "prompt": "What can you do now?"}])
    msx("insert into public.surveys (cohort_id, title, questions, created_by, sent_at, closes_at) values (%s, 'Merge', %s, %s, now() - interval '1 day', now() + interval '6 days') returning id", (cx, msq, people["ben"]))
    sv_m = su.fetchone()[0]
    def put(uid, when, text, survey=None):
        msx("insert into public.enrollments (cohort_id, user_id, joined_at) values (%s, %s, %s)", (cx, uid, when))
        msx("insert into public.survey_answers (survey_id, user_id, answers) values (%s, %s, %s)", (survey or sv_m, uid, json.dumps({"can-do": {"text": text}})))
    put(mia, "2026-03-01", "mia early"); put(moe, "2026-03-05", "moe later")
    msx("set session_replication_role = replica")
    msx("update public.survey_answers set updated_at = '2026-04-01' where user_id = %s", (mia,))
    msx("update public.survey_answers set updated_at = '2026-04-09' where user_id = %s", (moe,))
    msx("reset session_replication_role")
    msx("insert into public.shares (cohort_id, user_id, kind, url, note) values (%s, %s, 'bring-back', 'https://example.org/moe', 'moe''s')", (cx, moe))
    msx("insert into public.prep_answers (session_id, cohort_id, user_id, question_id, body) values (%s, %s, %s, 'q1', 'moe prep')", (sx, cx, moe))
    msx("insert into public.role_changes (subject, \"right\", before, after) values (%s, 'teacher', false, false)", (moe,))
    def survey_count():
        msx("reset role")
        msx("select count(*) from public.survey_answers where survey_id = %s", (sv_m,))
        return su.fetchone()[0]
    before = survey_count()
    code = offer("moe")
    check("a Google account that has already joined and answered can offer itself", code is not None)
    check("the account that joined first takes the later one in, with its Google sign-in",
          attempt(as_user("mia"), "select public.accept_account_merge(%s)", (code,)) and "moe@example.edu" in last_rows[0][0] and users_google(mia) == ["g-mia", "g-moe"])
    msx("reset role")
    msx("select count(*), bool_and(joined_at = '2026-03-01'::timestamptz) from public.enrollments where cohort_id = %s and user_id = %s", (cx, mia))
    check("both were enrolled: one enrollment remains, with the earlier join", su.fetchone() == (1, True))
    check("both had answered one survey: the count never goes up", survey_count() == before - 1 == 1)
    msx("select answers -> 'can-do' ->> 'text' from public.survey_answers where survey_id = %s", (sv_m,))
    check("and the later answer is the one kept", su.fetchall() == [("moe later",)])
    msx("select count(*) from public.shares where user_id = %s and cohort_id = %s", (mia, cx))
    check("what the other account made is now the person's", su.fetchone()[0] == 1)
    msx("select count(*) from public.prep_answers where user_id = %s", (mia,))
    check("their words before a session too", su.fetchone()[0] == 1)
    check("a log that only says who stays on an account that is left", exists_user(moe) and users_google(moe) == [])
    check("a leader reads the survey's count with no answers under three, and no list of who answered",
          attempt(as_user("ben"), "select public.survey_results(%s)", (sv_m,)) and last_rows[0][0]["answered"] == 1 and last_rows[0][0]["answers"] == []
          and mia not in json.dumps(last_rows[0][0]) and moe not in json.dumps(last_rows[0][0]))

    as_system()
    put(nell, "2026-03-02", "nell"); put(ned, "2026-03-06", "ned")
    code = offer("nell")
    check("the account that joined later cannot take the earlier one: it is told which side to use",
          code is not None and not attempt(as_user("ned"), "select public.accept_account_merge(%s)", (code,)) and "joined first" in last_reason[0] and users_google(nell) == ["g-nell"])
    as_system()
    msx("select count(*) from public.survey_answers where survey_id = %s and user_id in (%s, %s)", (sv_m, nell, ned))
    check("nothing moved", su.fetchone()[0] == 2 and exists_user(nell))
    code = offer("ned")
    check("from the other side it works", code is not None and attempt(as_user("nell"), "select public.accept_account_merge(%s)", (code,)) and users_google(nell) == ["g-ned", "g-nell"] and not exists_user(ned))

    as_system()
    put(zed, "2026-03-07", "zed")
    cal_before = survey_count()
    code = offer("zed")
    check("a Google account with work in a cohort gives it to a GitHub account that is not in it yet",
          attempt(as_user("gh1"), "select public.accept_account_merge(%s)", (code,)) and enrolled(gh1, cx) == "enrolled" and not exists_user(zed))
    msx("select count(*) from public.survey_answers where survey_id = %s", (sv_m,))
    check("with its one survey answer, never two", su.fetchone()[0] == cal_before)
    check("their GitHub account now holds the Google sign-in", "g-zed" in users_google(gh1))

    as_system()
    put(ivy, "2026-03-08", "ivy late")
    msx("insert into public.enrollments (cohort_id, user_id) values (%s, %s) on conflict do nothing", (cx, people["dee"]))
    msx("insert into public.survey_answers (survey_id, user_id, answers) values (%s, %s, %s)", (sv_m, people["dee"], json.dumps({"can-do": {"text": "dee"}})))
    msx("set session_replication_role = replica")
    msx("update public.survey_answers set updated_at = '2099-01-01' where user_id = %s and survey_id = %s", (people["dee"], sv_m))
    msx("reset session_replication_role")
    n_before = survey_count()
    code = offer("ivy")
    check("both enrolled and both answered, Google into GitHub: the survey keeps one answer for the person",
          attempt(as_user("dee"), "select public.accept_account_merge(%s)", (code,)) and survey_count() == n_before - 1)
    msx("select answers -> 'can-do' ->> 'text' from public.survey_answers where survey_id = %s and user_id = %s", (sv_m, people["dee"]))
    check("the GitHub account's later answer wins", su.fetchall() == [("dee",)])

    # The tables whose own rules keep a row with its person still move.
    pat, pip = google_account("pat", "g-pat"), google_account("pip", "g-pip")
    msx("update public.profiles set created_at = '2026-01-20' where id = %s", (pat,))
    msx("insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'Q?') returning id", (cx, sx, people["ben"]))
    lc = su.fetchone()[0]
    msx("insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'pip says')", (lc, cx, pip))
    msx("insert into public.live_queue (cohort_id, session_id, user_id, kind, url, note) values (%s, %s, %s, 'app', 'https://pip.example/', 'n')", (cx, sx, pip))
    msx("insert into public.teacher_notes (cohort_id, student_id, author_id, session_id, body) values (%s, %s, %s, %s, 'note')", (cx, pip, people["ben"], sx))
    msx("insert into public.shares (cohort_id, user_id, kind, url, note) values (%s, %s, 'bring-back', 'https://example.org/pip', 'p') returning id", (cx, pip))
    pshare = su.fetchone()[0]
    msx("insert into public.feedback (share_id, author_id, body) values (%s, %s, 'pip wrote')", (pshare, pip))
    msx("insert into public.builder_apps (user_id, app_repo) values (%s, 'pip/app')", (pip,))
    msx("insert into public.model_copies (cohort_id, user_id, slug, v, session_id, value) values (%s, %s, 'm-one', 4, %s, %s::jsonb)", (cx, pip, sx, json.dumps({"slug": "m-one", "v": 4})))
    msx("insert into public.moment_feedback (cohort_id, session_id, learner_id, author_id, at_s, body) values (%s, %s, %s, %s, 30, 'about pip')", (cx, sx, pip, people["ben"]))
    msx("insert into public.panel_places (cohort_id, user_id, at, showing) values (%s, %s, 'session', '{\"route\": \"tab\", \"name\": \"x\", \"asking\": false}'::jsonb)", (cx, pip))
    msx("insert into public.workbooks (cohort_id, session_id, kind, title, blocks) values (%s, %s, 'individual', 'Mine', '[{\"key\":\"b1\",\"type\":\"free\",\"text\":\"Why?\"}]') returning id", (cx, sx))
    wbk = su.fetchone()[0]
    msx("insert into public.workbook_answers (workbook_id, cohort_id, user_id, block, value) values (%s, %s, %s, 'b1', '{\"text\": \"pip\"}')", (wbk, cx, pip))
    code = offer("pip")
    check("a person with rows in tables that guard them is taken in by the older account",
          code is not None and attempt(as_user("pat"), "select public.accept_account_merge(%s)", (code,)))
    for tbl, col in [("live_answers", "user_id"), ("live_queue", "user_id"), ("teacher_notes", "student_id"), ("feedback", "author_id"),
                     ("builder_apps", "user_id"), ("model_copies", "user_id"), ("moment_feedback", "learner_id"),
                     ("panel_places", "user_id"), ("workbook_answers", "user_id")]:
        msx("select count(*) filter (where %s = %%s), count(*) filter (where %s = %%s) from public.%s" % (col, col, tbl), (pat, pip))
        check("and its %s row is the person's now, in the table's own words" % tbl, su.fetchone() == (1, 0))
    check("the account was emptied and is gone", not exists_user(pip))
    check("and the guard is back on afterwards: a person still cannot hand their survey answer to someone else",
          not attempt(as_user("mia"), "update public.survey_answers set user_id = %s where user_id = %s", (people["gh1"], mia)) and "stay with" in last_reason[0])

    # Refusals.
    kay, kim, lou = google_account("kay", "g-kay"), google_account("kim", "g-kim"), google_account("lou", "g-lou")
    as_system()
    msx("update public.profiles set created_at = '2026-01-10' where id = %s", (kay,))
    code = offer("kim")
    as_system()
    check("an agent cannot take in an account", not attempt(as_agent("kay"), "select public.accept_account_merge(%s)", (code,)))
    check("nor offer one", not attempt(as_agent("kim"), "select public.offer_account_merge()"))
    check("signed out, a code does nothing", not attempt(as_user(None), "select public.accept_account_merge(%s)", (code,)))
    check("a code made up is refused", not attempt(as_user("kay"), "select public.accept_account_merge(%s)", (wrong,)) and "expired" in last_reason[0])
    anon_user = str(uuid.uuid4())
    msx("insert into auth.users (id, raw_app_meta_data) values (%s, '{\"provider\": \"anonymous\"}')", (anon_user,))
    people["anonguest"] = anon_user
    check("a guest with no sign-in cannot take one in", not attempt(as_user("anonguest"), "select public.accept_account_merge(%s)", (code,)))
    as_system()
    msx("update private.account_merges set created_at = now() - interval '16 minutes' where code = %s", (code,))
    check("a stale code is refused between two Google accounts", not attempt(as_user("kay"), "select public.accept_account_merge(%s)", (code,)) and "expired" in last_reason[0] and users_google(kim) == ["g-kim"])
    code = offer("kim")
    check("a code works once", attempt(as_user("kay"), "select public.accept_account_merge(%s)", (code,))
          and not attempt(as_user("kay"), "select public.accept_account_merge(%s)", (code,)) and "expired" in last_reason[0])
    check("it moved the sign-in", users_google(kay) == ["g-kay", "g-kim"])
    c1 = offer("lou"); c2 = offer("lou")
    check("a second offer replaces the first",
          c1 is not None and c2 is not None and c1 != c2
          and not attempt(as_user("kay"), "select public.accept_account_merge(%s)", (c1,)) and "expired" in last_reason[0]
          and attempt(as_user("kay"), "select public.accept_account_merge(%s)", (c2,)) and "g-lou" in users_google(kay))

    # The list: every table that points at a person is moved or left behind on purpose.
    MOVED = sorted(f"{t}.{c}" for t, c in re.findall(r"\['(\w+)', '(\w+)'\]", (ROOT / "migrations" / "20261218010000_session_polls.sql").read_text()))
    LEFT = ['app_hides.hidden_by', 'boards.created_by', 'boards.updated_by', 'breakout_setups.updated_by', 'builder_app_hides.hidden_by', 'calendar_cancellations.owner', 'call_runs.set_by', 'cohort_announcements.author_id', 'cohort_teachers.user_id', 'cohorts.calendar_owner', 'cohorts.created_by', 'course_imports.created_by', 'credentials.issued_by', 'credentials.user_id', 'exchanges.created_by', 'github_access.user_id', 'live_checks.created_by', 'live_requests.going_by', 'live_room_state.presenter', 'live_room_state.updated_by', 'live_signals.created_by', 'open_item_dismissals.user_id', 'questions.owner_id', 'recognitions.given_by', 'recognitions.user_id', 'repo_roles.set_by', 'repo_roles.user_id', 'role_changes.actor', 'role_changes.subject', 'room_posts.user_id', 'room_recordings.created_by', 'room_sends.created_by', 'scene_decks.updated_by', 'scene_notes.updated_by', 'scenes.created_by', 'session_notes.saved_by', 'setup_requests.requested_by', 'show_state.updated_by', 'surveys.created_by', 'teacher_notes.author_id', 'teacher_requests.decided_by', 'teacher_requests.user_id', 'teachers.invited_by', 'teachers.user_id', 'time_poll_answers.joined_by', 'time_polls.created_by', 'workbook_answers.updated_by']
    as_system()
    msx("""select cl.relname || '.' || a.attname
                    from pg_constraint con join pg_class cl on cl.oid = con.conrelid join pg_namespace n on n.oid = cl.relnamespace
                    join pg_attribute a on a.attrelid = cl.oid and a.attnum = con.conkey[1]
                   where con.contype = 'f' and array_length(con.conkey, 1) = 1 and n.nspname = 'public'
                     and con.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass) and cl.relname <> 'profiles'""")
    now_fk = sorted(r[0] for r in su.fetchall())
    expected = sorted(set(MOVED) | set(LEFT))
    if now_fk != expected:
        print("     new:", sorted(set(now_fk) - set(expected)), "gone:", sorted(set(expected) - set(now_fk)))
    check("every table that points at a person is moved in a merge or left behind on purpose", now_fk == expected)


    # Session polls (migration 20261218010000). Ben, December 14, 2026: "The
    # date should be 'Not Decided' and it should be decided by a poll."
    sp_c = mkcohort("sp-cohort")
    sp_other = mkcohort("sp-other")
    sess = {}
    for n in (1, 2, 3):
        msx("insert into public.sessions (cohort_id, number) values (%s, %s) returning id", (sp_c, n))
        sess[n] = su.fetchone()[0]
    msx("insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (sp_other,))
    other_sess = su.fetchone()[0]
    tess = google_account("tess", "g-tess")
    uma = google_account("uma", "g-uma")
    msx("insert into public.enrollments (cohort_id, user_id) values (%s, %s), (%s, %s)", (sp_c, tess, sp_c, uma))
    mkdates = ("insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes, minutes, starts_on, kind, session_id, cohort_id, session_minutes) "
               "values ('Session poll', %s, %s, 1080, 1140, 30, '{1080,1110,1140}', %s, 'dates', %s, %s, 60) returning id, token")
    check("a leader makes a poll for one of their sessions",
          attempt(as_user("ben"), mkdates, ("America/Denver", [0, 1, 2, 13], "2027-03-08", sess[1], sp_c)))
    sp1, sp1_tok = last_rows[0]
    check("one poll is open for a session at a time",
          not attempt(as_user("ben"), mkdates, ("America/Denver", [0], "2027-03-08", sess[1], sp_c)))
    check("a poll offers at most fourteen days", not attempt(as_user("ben"), mkdates, ("America/Denver", [14], "2027-03-08", sess[2], sp_c)))
    check("a session poll starts on a date", not attempt(as_user("ben"), mkdates, ("America/Denver", [0], None, sess[2], sp_c)))
    check("a session poll names a session of its own cohort", not attempt(as_user("ben"), mkdates, ("America/Denver", [0], "2027-03-08", other_sess, sp_c)))
    check("a weekly poll cannot name a session",
          not attempt(as_user("ben"), "insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes, session_id, cohort_id) values ('x', 'UTC', '{1}', 600, 600, 30, %s, %s)", (sess[2], sp_c)))
    check("a learner cannot make a session's poll", not attempt(as_user("tess"), mkdates, ("America/Denver", [0], "2027-03-08", sess[2], sp_c)))
    check("nor an agent", not attempt(as_agent("ben"), mkdates, ("America/Denver", [0], "2027-03-08", sess[2], sp_c)))
    check("a poll keeps its session", not attempt(as_user("ben"), "update public.time_polls set session_id = %s where id = %s", (sess[2], sp1)))
    anon = as_user(None)
    check("anyone with the link reads its kind and session",
          attempt(anon, "select public.time_poll(%s) ->> 'kind', public.time_poll(%s) ->> 'session_number'", (sp1_tok, sp1_tok)) and last_rows == [("dates", "1")])
    # Waiting for you, before anyone answers.
    check("a member is asked to answer the poll",
          attempt(as_user("tess"), "select kind, session_number, token from public.my_open_items() where slug = 'sp-cohort' and kind = 'poll'") and last_rows == [("poll", 1, sp1_tok)])
    check("a leader is asked to date only the first session with no poll",
          attempt(as_user("ben"), "select kind, session_number from public.my_open_items() where slug = 'sp-cohort' and kind = 'undated' order by session_number") and last_rows == [("undated", 2)])
    check("and has nothing to choose yet", attempt(as_user("ben"), "select count(*) from public.my_open_items() where kind = 'choose'") and last_rows == [(0,)])
    # A signed-in answer.
    check("a signed-in member answers with no name typed",
          attempt(as_user("tess"), "select public.answer_time_poll(%s, null, '{1080,1110}', '{2520}')", (sp1_tok,)))
    check("a time the poll does not offer is refused",
          not attempt(as_user("tess"), "select public.answer_time_poll(%s, 'Tess', '{1081}')", (sp1_tok,)))
    check("a signed-in member answers with no name typed (again, within the poll)",
          attempt(as_user("tess"), "select public.answer_time_poll(%s, null, '{1080,1110,1140}', '{2520}')", (sp1_tok,)))
    msx("select user_id::text, name, works from public.time_poll_answers where poll_id = %s", (sp1,))
    rows = su.fetchall()
    check("the answer is tied to the member, in their own name", len(rows) == 1 and rows[0][0] == tess and rows[0][1] == "tess")
    check("answering again changes the one answer",
          attempt(as_user("tess"), "select public.answer_time_poll(%s, null, '{1080}')", (sp1_tok,))
          and (msx("select count(*), min(cardinality(works)) from public.time_poll_answers where poll_id = %s and user_id = %s", (sp1, tess)) or su.fetchone() == (1, 1)))
    check("the member finds their answer again on another device",
          attempt(as_user("tess"), "select public.my_time_poll_answer_signed_in(%s) ->> 'name'", (sp1_tok,)) and last_rows == [("tess",)])
    check("no one else gets it that way", attempt(as_user("uma"), "select public.my_time_poll_answer_signed_in(%s)", (sp1_tok,)) and last_rows == [(None,)])
    check("a signed-out person still answers with a name",
          attempt(as_user(None), "select public.answer_time_poll(%s, 'Guest Gale', '{1110}')", (sp1_tok,)))
    check("a signed-out answer needs a name", not attempt(as_user(None), "select public.answer_time_poll(%s, '', '{1110}')", (sp1_tok,)))
    check("the member no longer waits on the poll", attempt(as_user("tess"), "select count(*) from public.my_open_items() where kind = 'poll'") and last_rows == [(0,)])
    check("another member still does", attempt(as_user("uma"), "select count(*) from public.my_open_items() where kind = 'poll'") and last_rows == [(1,)])
    check("a leader has answers to choose from",
          attempt(as_user("ben"), "select kind, session_number, amount, token = %s from public.my_open_items() where kind = 'choose'", (str(sp1),)) and last_rows == [("choose", 1, 2, True)])
    check("a learner reads no one's answer", attempt(as_user("uma"), "select count(*) from public.time_poll_answers") and last_rows == [(0,)])
    check("a weekly poll cannot be made from a session's poll", not attempt(as_user("ben"), "select public.time_poll_to_cohort(%s, 1080, '{}', 'T', 'sp-weekly')", (sp1,)) and "session" in last_reason[0])
    # Choosing the time.
    check("a learner cannot choose the time", not attempt(as_user("tess"), "select public.settle_session_poll(%s, 1080)", (sp1,)))
    check("nor an agent", not attempt(as_agent("ben"), "select public.settle_session_poll(%s, 1080)", (sp1,)))
    check("nor a signed-out person", not attempt(as_user(None), "select public.settle_session_poll(%s, 1080)", (sp1,)))
    check("a leader of another cohort cannot", not attempt(as_user("dee"), "select public.settle_session_poll(%s, 1080)", (sp1,)))
    check("a time the poll does not offer is refused", not attempt(as_user("ben"), "select public.settle_session_poll(%s, 1081)", (sp1,)))
    check("the leader chooses day 0 at 6:00 PM, before daylight time begins",
          attempt(as_user("ben"), "select public.settle_session_poll(%s, 1080)", (sp1,)))
    msx("select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') from public.sessions where id = %s", (sess[1],))
    check("March 8, 2027 at 6:00 PM in Denver is 1:00 AM UTC the next day (UTC-7)", su.fetchone() == ("2027-03-09 01:00",))
    msx("select open from public.time_polls where id = %s", (sp1,))
    check("the poll closes", su.fetchone() == (False,))
    check("a closed poll takes no answers", not attempt(as_user("uma"), "select public.answer_time_poll(%s, null, '{1080}')", (sp1_tok,)))
    check("a poll cannot be chosen twice", not attempt(as_user("ben"), "select public.settle_session_poll(%s, 1080)", (sp1,)))
    check("with the poll closed, the session is undated no more, and no one waits",
          attempt(as_user("ben"), "select count(*) from public.my_open_items() where kind in ('choose') ") and last_rows == [(0,)]
          and attempt(as_user("uma"), "select count(*) from public.my_open_items() where kind = 'poll'") and last_rows == [(0,)])
    check("a closed poll can be reopened, and a second open poll for the session cannot be",
          attempt(as_user("ben"), mkdates, ("America/Denver", [7], "2027-03-08", sess[1], sp_c))
          and not attempt(as_user("ben"), "update public.time_polls set open = true where id = %s", (sp1,)))
    # Across the daylight-saving change: day 7 is March 15, after it began on the 14th.
    check("the leader chooses day 7 at 6:30 PM, after daylight time began",
          attempt(as_user("ben"), mkdates, ("America/Denver", [7], "2027-03-08", sess[2], sp_c)) and attempt(as_user("ben"), "select public.settle_session_poll(%s, %s)", (last_rows[0][0], 7 * 1440 + 1110)))
    msx("select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') from public.sessions where id = %s", (sess[2],))
    check("March 15, 2027 at 6:30 PM in Denver is 12:30 AM UTC the next day (UTC-6)", su.fetchone() == ("2027-03-16 00:30",))
    check("a session with a date and no open poll asks nothing of its leader",
          attempt(as_user("ben"), "select session_number from public.my_open_items() where slug = 'sp-cohort' and kind = 'undated'") and last_rows == [(3,)])
    # Setting a row aside.
    msx("select id::text from public.sessions where cohort_id = %s and starts_at is null order by number", (sp_c,))
    undated_ids = [r[0] for r in su.fetchall()]
    check("one undated session is left, so one row", len(undated_ids) == 1)
    dis = "select count(*) from public.open_item_dismissals"
    check("a leader sets the row aside", attempt(as_user("ben"), "select public.set_aside_item('undated', %s)", (undated_ids[0],)))
    check("and it is gone",
          attempt(as_user("ben"), "select count(*) from public.my_open_items() where slug = 'sp-cohort' and kind = 'undated'") and last_rows == [(0,)])
    check("setting it aside twice changes nothing", attempt(as_user("ben"), "select public.set_aside_item('undated', %s)", (undated_ids[0],))
          and attempt(as_user("ben"), dis) and last_rows == [(1,)])
    check("no one else sees the dismissal", attempt(as_user("tess"), dis) and last_rows == [(0,)])
    check("another person cannot add one in a leader's name",
          not attempt(as_user("tess"), "insert into public.open_item_dismissals (user_id, kind, ref) values (%s, 'undated', 'x')", (people["ben"],)))
    check("nor remove one", attempt(as_user("tess"), "delete from public.open_item_dismissals returning 1") and last_rows == []
          and attempt(as_user("ben"), dis) and last_rows == [(1,)])
    check("an agent cannot set one aside", not attempt(as_agent("ben"), "select public.set_aside_item('undated', 'x')"))
    check("nor bring one back", not attempt(as_agent("ben"), "select public.bring_back_item('undated', %s)", (undated_ids[0],)))
    check("a signed-out person cannot", not attempt(as_user(None), "select public.set_aside_item('undated', 'x')"))
    check("a duty to someone else cannot be set aside", not attempt(as_user("tess"), "select public.set_aside_item('poll', 'x')"))
    check("bringing it back returns the row",
          attempt(as_user("ben"), "select public.bring_back_item('undated', %s)", (undated_ids[0],))
          and attempt(as_user("ben"), "select session_number from public.my_open_items() where slug = 'sp-cohort' and kind = 'undated'") and last_rows == [(3,)])
    check("bringing back what another set aside changes nothing for them",
          attempt(as_user("ben"), "select public.set_aside_item('undated', %s)", (undated_ids[0],))
          and attempt(as_user("tess"), "select public.bring_back_item('undated', %s)", (undated_ids[0],))
          and attempt(as_user("ben"), dis) and last_rows == [(1,)])
    attempt(as_user("ben"), "select public.bring_back_item('undated', %s)", (undated_ids[0],))
    # A merge moves a person's poll answers; two answers to one poll become one.
    mkpoll2 = ("insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes, minutes, starts_on, kind, session_id, cohort_id) "
               "values ('Merge poll', 'UTC', '{0,1}', 600, 630, 30, '{600,630}', '2027-06-01', 'dates', %s, %s) returning id, token")
    attempt(as_user("ben"), mkpoll2, (sess[3], sp_c))
    mp, mp_tok = last_rows[0]
    pia, quin = google_account("pia", "g-pia"), google_account("quin", "g-quin")
    msx("update public.profiles set created_at = '2026-01-12' where id = %s", (pia,))
    check("a Google account answers", attempt(as_user("pia"), "select public.answer_time_poll(%s, null, '{600}')", (mp_tok,)))
    c1 = offer("pia")
    check("its poll answer moves to the account that takes it in", attempt(as_user("ben"), "select public.accept_account_merge(%s)", (c1,))
          and (msx("select user_id::text from public.time_poll_answers where poll_id = %s", (mp,)) or su.fetchall() == [(people["ben"],)]))
    check("Ben answers too, and the other account answers the same poll",
          attempt(as_user("quin"), "select public.answer_time_poll(%s, null, '{630}')", (mp_tok,)) and attempt(as_user("ben"), "select public.answer_time_poll(%s, null, '{600,630}')", (mp_tok,)))
    c2 = offer("quin")
    check("a merge never adds an answer: one answer to the poll is left",
          attempt(as_user("ben"), "select public.accept_account_merge(%s)", (c2,))
          and (msx("select count(*) from public.time_poll_answers where poll_id = %s and user_id = %s", (mp, people["ben"])) or su.fetchone() == (1,)))

    # Session surveys (migration 20261219010000). Ben, December 14, 2026: "if
    # we are doing a cohort, we should not do a survey at the end of each
    # session."
    msx("select count(*) from public.surveys where cohort_id = %s", (sp_c,))
    check("making a cohort and its sessions makes no survey", su.fetchone() == (0,))
    qs = json.dumps([{"id": "q1", "kind": "open", "prompt": "What worked?"}])
    mksurvey = "insert into public.surveys (cohort_id, title, questions, session_id) values (%s, 'About Session 1', %s, %s) returning id"
    check("a leader adds a survey for one of the cohort's sessions", attempt(as_user("ben"), mksurvey, (sp_c, qs, sess[1])))
    ss = last_rows[0][0]
    check("a survey for another cohort's session is refused", not attempt(as_user("ben"), mksurvey, (sp_c, qs, other_sess)))
    check("a learner cannot add one", not attempt(as_user("tess"), mksurvey, (sp_c, qs, sess[1])))
    check("nor an agent", not attempt(as_agent("ben"), mksurvey, (sp_c, qs, sess[1])))
    check("a survey cannot move to another session", not attempt(as_user("ben"), "update public.surveys set session_id = %s where id = %s", (sess[2], ss)))
    check("a cohort's own survey has no session", attempt(as_user("ben"), "insert into public.surveys (cohort_id, title, questions) values (%s, 'The end', %s) returning session_id", (sp_c, qs)) and last_rows == [(None,)])
    check("a session's survey sends like any other", attempt(as_user("ben"), "select public.send_survey(%s, 7)", (ss,)))
    check("a member is asked to answer it", attempt(as_user("tess"), "select count(*) from public.my_open_items() where kind = 'survey' and label = 'About Session 1'") and last_rows == [(1,)])
    check("a member answers it", attempt(as_user("tess"), "insert into public.survey_answers (survey_id, answers) values (%s, %s)", (ss, json.dumps({"q1": {"text": "The poll."}}))))
    check("a leader reads nothing under three answers",
          attempt(as_user("ben"), "select (public.survey_results(%s) ->> 'shown'), (public.survey_results(%s) ->> 'answered')", (ss, ss)) and last_rows == [("false", "1")])
    # When leaders see answers (migration 20261225010000). Ben, December 17, 2026:
    # "There is no reason why '3 people' have to respond for me to be able to see the responses."
    check("a survey made without a choice keeps the rule it always had", attempt(as_user("ben"), "select reveal_after from public.surveys where id = %s", (ss,)) and last_rows == [(3,)])
    mkearly = "insert into public.surveys (cohort_id, title, questions, session_id, reveal_after) values (%s, 'Early look', %s, %s, 1) returning id"
    check("a leader can choose to see answers as they come in", attempt(as_user("ben"), mkearly, (sp_c, qs, sess[2])))
    se = last_rows[0][0]
    check("only 1 or 3 is allowed", not attempt(as_user("ben"), "insert into public.surveys (cohort_id, title, questions, reveal_after) values (%s, 'Odd', %s, 2)", (sp_c, qs)))
    check("it sends like any other", attempt(as_user("ben"), "select public.send_survey(%s, 7)", (se,)))
    check("a member answers it", attempt(as_user("tess"), "insert into public.survey_answers (survey_id, answers) values (%s, %s)", (se, json.dumps({"q1": {"text": "Soon."}}))))
    check("the leader reads the one answer, without a name",
          attempt(as_user("ben"), "select (public.survey_results(%s) ->> 'shown'), public.survey_results(%s) -> 'answers' -> 0 ->> 'name'", (se, se)) and last_rows == [("true", None)])
    check("the choice cannot change once the survey is sent", not attempt(as_user("ben"), "update public.surveys set reveal_after = 3 where id = %s", (se,)))
    check("a survey sent under the three rule still hides one answer", attempt(as_user("ben"), "select (public.survey_results(%s) ->> 'shown')", (ss,)) and last_rows == [("false",)])
    check("a leader cannot delete a survey once it is sent, as before", attempt(as_user("ben"), "delete from public.surveys where id = %s returning 1", (ss,)) and last_rows == [])
    check("deleting its session takes the survey with it", attempt(as_user("ben"), "select public.delete_session(%s)", (sess[1],))
          and (msx("select count(*) from public.surveys where id = %s", (ss,)) or su.fetchone() == (0,)))

    # A person's shelf of shapes (migration 20261124010000).
    check("someone keeps a shelf of shapes for the board",
          attempt(as_user("bea"), "insert into public.board_libraries (items) values ('[{\"id\": \"s1\"}]') returning user_id", ()) and last_rows == [(people["bea"],)])
    for who in ("ben", "eve", "dee"):
        cur = as_user(who); cur.execute("select count(*) from public.board_libraries")
        check("%s does not see bea's shelf" % who, cur.fetchone()[0] == 0)
    check("nor does the public", not attempt(as_user(None), "select count(*) from public.board_libraries") or last_rows == [(0,)])
    check("nobody writes to another person's shelf",
          not attempt(as_user("eve"), "insert into public.board_libraries (user_id, items) values (%s, '[]')", (people["fay"],))
          and attempt(as_user("eve"), "update public.board_libraries set items = '[]' where user_id = %s returning 1", (people["bea"],)) and last_rows == [])
    check("nor gives theirs away", not attempt(as_user("bea"), "update public.board_libraries set user_id = %s", (people["fay"],)))
    check("an agent reads its person's shelf", attempt(as_agent("bea"), "select items -> 0 ->> 'id' from public.board_libraries") and last_rows == [("s1",)])
    check("and cannot change it, add one, or remove it",
          attempt(as_agent("bea"), "update public.board_libraries set items = '[]' returning 1") and last_rows == []
          and not attempt(as_agent("eve"), "insert into public.board_libraries (items) values ('[]')")
          and attempt(as_agent("bea"), "delete from public.board_libraries returning 1") and last_rows == [])
    check("a shelf is a list", not attempt(as_user("bea"), "update public.board_libraries set items = '{}'"))
    check("and no larger than a megabyte", not attempt(as_user("bea"), "update public.board_libraries set items = %s", (json.dumps(["x" * 1000001]),)))

    # Deleting an account: what someone put on a board stays, without their
    # name, and the board goes on working (migration 20261124020000).
    as_system()
    zed = new_account("zelda", {"provider": "github"}, {"user_name": "zelda", "provider_id": "7701"})
    yan = new_account("yanni", {"provider": "github"}, {"user_name": "yanni", "provider_id": "7702"})
    ben = as_user("ben")
    attempt(ben, "insert into public.cohorts (slug, title, created_by, status) values ('forget-test', 'Forget', %s, 'open') returning id", (people["ben"],))
    zc = last_rows[0][0]
    attempt(ben, "insert into public.sessions (cohort_id, number) values (%s, 1) returning id", (zc,))
    z1 = last_rows[0][0]
    for name in ("zelda", "yanni"):
        attempt(as_user(name), "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (zc, people[name]))
    attempt(as_user("zelda"), "select id from public.open_board(%s, %s, null)", (zc, z1))
    zb = last_rows[0][0]
    def card(nid, who, name, version=1):
        return dict(el(nid, version, 5), customData={"note": nid, "by": who, "name": name, "pin": True})
    def vote(nid, who):
        return dict(el("vote-%s-%s" % (nid, who), 1, 5), customData={"vote": nid, "by": who})
    words = dict(el("n1-t", 1, 5), type="text", text="my idea")
    attempt(as_user("zelda"), "select saved from public.save_board(%s, 0, %s)", (zb, json.dumps(
        [card("n1", people["zelda"], "Zed Z"), words, card("n2", people["yanni"], "Yan Y"), vote("n2", people["zelda"]), vote("n1", people["yanni"])])))
    check("the last person to draw on a board they opened can delete their account",
          attempt(as_user("zelda"), "select public.delete_my_account()") and not exists_user(people["zelda"]))
    def board_now():
        as_system()
        su.execute("select scene from public.boards where id = %s", (zb,))
        return {e["id"]: e for e in su.fetchone()[0]["elements"]}
    now = board_now()
    check("their note stays, with its words and without their name",
          now.get("n1", {}).get("customData") == {"note": "n1", "pin": True} and now.get("n1-t", {}).get("text") == "my idea")
    check("their vote goes, and nothing on the board names them", "vote-n2-%s" % people["zelda"] not in now
          and people["zelda"] not in json.dumps(now) and "Zed" not in json.dumps(now))
    check("everyone else's names and votes stay",
          now.get("n2", {}).get("customData", {}).get("name") == "Yan Y" and "vote-n1-%s" % people["yanni"] in now)
    as_system(); su.execute("select created_by, updated_by from public.boards where id = %s", (zb,))
    check("the board no longer says who opened it or drew last", su.fetchone() == (None, None))
    check("a page still open when they left saves",
          attempt(as_user("yanni"), "select saved from public.save_board(%s, 0, %s)", (zb, json.dumps(
              [card("n1", people["zelda"], "Zed Z", version=9), vote("n2", people["zelda"])]))) and last_rows == [(True,)])
    now = board_now()
    check("and does not bring the name back", now["n1"]["version"] == 9 and people["zelda"] not in json.dumps(now) and "Zed" not in json.dumps(now))
    check("and says who saved it", attempt(as_user("yanni"), "select updated_by from public.boards where id = %s", (zb,)) and last_rows == [(people["yanni"],)])
    check("a person cannot unsay who opened a board, or say someone else did",
          not attempt(as_user("yanni"), "update public.boards set created_by = %s where id = %s", (people["yanni"], zb)))
    attempt(as_user("ben"), "insert into public.sessions (cohort_id, number) values (%s, 2) returning id", (zc,))
    attempt(as_user("yanni"), "select id from public.open_board(%s, %s, null)", (zc, last_rows[0][0]))
    check("nor can anyone empty it while the person is here",
          not attempt(as_user("ben"), "update public.boards set created_by = null where id = %s", (last_rows[0][0],)) and "stays with its session" in last_reason[0])

    # The same for everything else that only says who did it.
    as_system()
    su.execute("""select count(*) from public.workbook_answers where updated_by = %s""", (people["bea"],))
    wrote = su.fetchone()[0]
    check("someone who wrote in a room's workbook can delete their account",
          wrote > 0 and attempt(as_user("bea"), "select public.delete_my_account()") and not exists_user(people["bea"]))
    as_system()
    lil = new_account("lilith", {"provider": "github"}, {"user_name": "lilith", "provider_id": "7703"})
    su.execute("insert into public.teachers (user_id) values (%s) on conflict do nothing", (lil,))
    su.execute("select set_config('request.jwt.claim.sub', %s, false)", (lil,))
    su.execute("update public.show_state set stage = 'welcome', stage_ref = null returning session_id")
    touched = len(su.fetchall())
    su.execute("update public.scene_notes set body = body")
    su.execute("insert into public.scenes (cohort_id, session_id, position, kind, title, minutes) values (%s, %s, 0, 'talk', 'Hello', 3) returning created_by", (zc, z1))
    made_scene = su.fetchone()[0] == lil
    su.execute("insert into public.live_checks (cohort_id, session_id, created_by, prompt, kind) values (%s, %s, %s, 'Why?', 'short') returning id", (zc, z1, lil))
    su.execute("insert into public.live_signals (cohort_id, session_id, created_by, kind, body) values (%s, %s, %s, 'card', 'Hi')", (zc, z1, lil))
    check("a leader who ran a session can delete their account",
          touched > 0 and made_scene and attempt(as_user("lilith"), "select public.delete_my_account()") and not exists_user(lil))
    as_system()
    su.execute("select created_by from public.scenes where session_id = %s", (z1,))
    check("what they made stays, without them", su.fetchall() == [(None,)])
    check("a leader cannot take their own name off a question while they are here",
          not attempt(as_user("ben"), "update public.live_checks set created_by = null where created_by = %s", (people["ben"],)) and "stays in the session" in last_reason[0])

    # Delete anything you lead (migration 20261215010000). Ben, December 14,
    # 2026: "there are still A LOT of 'delete me' components throughout my
    # account with almost no way to actually delete them through the
    # interface." A cohort's maker (or an admin) deletes it with everything in
    # it; a leader deletes a session, survey, or poll of theirs; an exchange's
    # maker deletes it. Nobody else, and nothing outside the thing goes.
    as_system()
    FK_EXPECTED = sorted([
        "cohorts<-boards.cohort_id cascade",
        "cohorts<-breakout_rooms.cohort_id set null",
        "cohorts<-breakout_setups.cohort_id cascade",
        "cohorts<-calendar_contacts.cohort_id cascade",
        "cohorts<-call_guests.cohort_id cascade",
        "cohorts<-call_runs.cohort_id cascade",
        "cohorts<-cohort_announcements.cohort_id cascade",
        "cohorts<-cohort_invites.cohort_id cascade",
        "cohorts<-cohort_teachers.cohort_id cascade",
        "cohorts<-course_imports.cohort_id set null",
        "cohorts<-course_imports.refresh_of cascade",
        "cohorts<-course_sources.cohort_id cascade",
        "cohorts<-credentials.cohort_id set null",
        "cohorts<-enrollments.cohort_id cascade",
        "cohorts<-exchanges.cohort_id cascade",
        "cohorts<-github_access.cohort_id cascade",
        "cohorts<-groups.cohort_id cascade",
        "cohorts<-live_answers.cohort_id cascade",
        "cohorts<-live_checks.cohort_id cascade",
        "cohorts<-live_queue.cohort_id cascade",
        "cohorts<-live_requests.cohort_id cascade",
        "cohorts<-live_room_state.cohort_id cascade",
        "cohorts<-live_signals.cohort_id cascade",
        "cohorts<-model_copies.cohort_id cascade",
        "cohorts<-moment_feedback.cohort_id cascade",
        "cohorts<-panel_places.cohort_id cascade",
        "cohorts<-prep_answers.cohort_id cascade",
        "cohorts<-questions.cohort_id cascade",
        "cohorts<-recognitions.cohort_id cascade",
        "cohorts<-reminder_threads.cohort_id cascade",
        "cohorts<-repo_roles.cohort_id cascade",
        "cohorts<-room_posts.cohort_id cascade",
        "cohorts<-room_recording_declines.cohort_id cascade",
        "cohorts<-room_recordings.cohort_id cascade",
        "cohorts<-room_sends.cohort_id cascade",
        "cohorts<-scene_decks.cohort_id cascade",
        "cohorts<-scene_notes.cohort_id cascade",
        "cohorts<-scenes.cohort_id cascade",
        "cohorts<-session_caption_reads.cohort_id cascade",
        "cohorts<-session_captions.cohort_id cascade",
        "cohorts<-session_events.cohort_id cascade",
        "cohorts<-session_marks.cohort_id cascade",
        "cohorts<-session_notes.cohort_id cascade",
        "cohorts<-session_reads.cohort_id cascade",
        "cohorts<-session_talk.cohort_id cascade",
        "cohorts<-session_words.cohort_id cascade",
        "cohorts<-sessions.cohort_id cascade",
        "cohorts<-setup_requests.cohort_id cascade",
        "cohorts<-share_confirmations.cohort_id cascade",
        "cohorts<-shares.cohort_id cascade",
        "cohorts<-show_state.cohort_id cascade",
        "cohorts<-surveys.cohort_id cascade",
        "cohorts<-talk_names.cohort_id cascade",
        "cohorts<-teacher_notes.cohort_id cascade",
        "cohorts<-time_polls.cohort_id set null",
        "cohorts<-workbook_answers.cohort_id cascade",
        "cohorts<-workbooks.cohort_id cascade",
        "exchanges<-exchange_posts.exchange_id cascade",
        "groups<-boards.group_id cascade",
        "groups<-group_members.group_id cascade",
        "groups<-live_room_state.group_id cascade",
        "groups<-live_signals.group_id cascade",
        "groups<-room_posts.group_id cascade",
        "groups<-room_recording_declines.group_id cascade",
        "groups<-room_recordings.group_id cascade",
        "groups<-room_sends.group_id cascade",
        "groups<-workbook_answers.group_id cascade",
        "live_checks<-groups.room_check set null",
        "live_checks<-live_answers.check_id cascade",
        "live_checks<-live_checks.rerun_of set null",
        "live_checks<-room_posts.check_id cascade",
        "scenes<-scene_decks.scene_id cascade",
        "scenes<-scene_notes.scene_id cascade",
        "sessions<-boards.session_id cascade",
        "sessions<-breakout_setups.session_id cascade",
        "sessions<-call_runs.session_id cascade",
        "sessions<-groups.session_id set null",
        "sessions<-live_checks.session_id cascade",
        "sessions<-live_queue.session_id cascade",
        "sessions<-live_requests.session_id cascade",
        "sessions<-live_room_state.session_id cascade",
        "sessions<-live_signals.session_id cascade",
        "sessions<-model_copies.session_id set null",
        "sessions<-moment_feedback.session_id cascade",
        "sessions<-prep_answers.session_id cascade",
        "sessions<-recognitions.session_id set null",
        "sessions<-room_posts.session_id cascade",
        "sessions<-room_recording_declines.session_id cascade",
        "sessions<-room_recordings.session_id cascade",
        "sessions<-room_sends.session_id cascade",
        "sessions<-scenes.session_id cascade",
        "sessions<-session_caption_reads.session_id cascade",
        "sessions<-session_captions.session_id cascade",
        "sessions<-session_events.session_id cascade",
        "sessions<-session_marks.session_id cascade",
        "sessions<-session_notes.session_id cascade",
        "sessions<-session_reads.session_id cascade",
        "sessions<-session_talk.session_id cascade",
        "sessions<-session_words.session_id cascade",
        "sessions<-shares.session_id set null",
        "sessions<-show_state.session_id cascade",
        "sessions<-teacher_notes.session_id set null",
        "sessions<-time_polls.session_id cascade",
        "sessions<-workbooks.session_id cascade",
        "sessions<-surveys.session_id cascade",
        "surveys<-survey_answers.survey_id cascade",
        "surveys<-survey_notices.survey_id cascade",
        "time_polls<-time_poll_answers.poll_id cascade",
        "workbooks<-workbook_answers.workbook_id cascade",
    ])
    su.execute("""select rf.relname || '<-' || cl.relname || '.' || a.attname || ' ' ||
                         case con.confdeltype when 'c' then 'cascade' when 'n' then 'set null' else 'REFUSES' end
                    from pg_constraint con join pg_class cl on cl.oid = con.conrelid join pg_class rf on rf.oid = con.confrelid
                    join pg_namespace n on n.oid = cl.relnamespace join pg_attribute a on a.attrelid = cl.oid and a.attnum = con.conkey[1]
                   where con.contype = 'f' and n.nspname = 'public'
                     and rf.relname in ('cohorts', 'sessions', 'surveys', 'time_polls', 'exchanges', 'scenes', 'live_checks', 'workbooks', 'groups')""")
    fk_now = sorted(r[0] for r in su.fetchall())
    if fk_now != FK_EXPECTED:
        print("     new:", sorted(set(fk_now) - set(FK_EXPECTED)), "gone:", sorted(set(FK_EXPECTED) - set(fk_now)))
    check("every foreign key to a cohort, session, survey, poll, or exchange is listed here, each chosen on purpose", fk_now == FK_EXPECTED)
    check("none of them refuses a delete", not any(r.endswith("REFUSES") for r in fk_now))

    dl = new_account("dlead", {"provider": "github"}, {"user_name": "dlead", "provider_id": "9301"})
    dc = new_account("dco", {"provider": "github"}, {"user_name": "dco", "provider_id": "9302"})
    do = new_account("dother", {"provider": "github"}, {"user_name": "dother", "provider_id": "9303"})
    da = new_account("dadmin", {"provider": "github"}, {"user_name": "dadmin", "provider_id": "9304"})
    dm = [new_account("dm%d" % i, {"provider": "github"}, {"user_name": "dm%d" % i, "provider_id": "931%d" % i}) for i in range(2)]
    dg = new_account("dguest", {"provider": "github"}, {"user_name": "dguest", "provider_id": "9320"})
    su.execute("insert into public.teachers (user_id) values (%s), (%s), (%s)", (dl, dc, do))
    su.execute("insert into public.teachers (user_id, can_admin) values (%s, true)", (da,))
    su.execute("insert into public.cohorts (slug, title, created_by, status, schedule) values ('dd-main', '(delete me) Survey test', %s, 'running', 'custom') returning id", (dl,))
    dcoh = su.fetchone()[0]
    su.execute("insert into public.cohorts (slug, title, created_by, status, schedule) values ('dd-other', 'Someone else''s cohort', %s, 'running', 'custom') returning id", (do,))
    docoh = su.fetchone()[0]
    su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s) on conflict do nothing", (dcoh, dc))
    for m in dm:
        su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (dcoh, m))
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (docoh, dm[0]))
    su.execute("insert into public.call_guests (cohort_id, user_id, name) values (%s, %s, 'guest')", (dcoh, dg))
    su.execute("insert into public.sessions (cohort_id, number, title) values (%s, 1, '(delete me) one') returning id", (dcoh,))
    ds1 = su.fetchone()[0]
    su.execute("insert into public.sessions (cohort_id, number, title) values (%s, 2, 'Two') returning id", (dcoh,))
    ds2 = su.fetchone()[0]
    su.execute("insert into public.sessions (cohort_id, number, title) values (%s, 1, 'Theirs') returning id", (docoh,))
    dos1 = su.fetchone()[0]
    su.execute("insert into public.live_checks (cohort_id, session_id, created_by, prompt) values (%s, %s, %s, 'Which?') returning id", (dcoh, ds1, dl))
    dq = su.fetchone()[0]
    su.execute("insert into public.live_answers (check_id, cohort_id, user_id, body) values (%s, %s, %s, 'An answer')", (dq, dcoh, dm[1]))
    su.execute("insert into public.prep_answers (session_id, cohort_id, user_id, question_id, body) values (%s, %s, %s, 'q1', 'Before class')", (ds2, dcoh, dm[0]))
    su.execute("insert into public.shares (cohort_id, user_id, session_id, kind, url, note) values (%s, %s, %s, 'bring-back', 'https://example.org/a', 'Mine')", (dcoh, dm[0], ds2))
    su.execute("insert into public.prep_answers (session_id, cohort_id, user_id, question_id, body) values (%s, %s, %s, 'q1', 'Elsewhere')", (dos1, docoh, dm[0]))
    dsq = json.dumps([{"id": "can-do", "kind": "open", "prompt": "What can you do now?"}])
    su.execute("insert into public.surveys (cohort_id, title, questions, created_by, sent_at, closes_at) values (%s, '(delete me) sent', %s, %s, now() - interval '9 days', now() - interval '2 days') returning id", (dcoh, dsq, dl))
    dsv = su.fetchone()[0]
    su.execute("insert into public.survey_answers (survey_id, user_id, answers) values (%s, %s, %s)", (dsv, dm[1], json.dumps({"can-do": {"text": "Ship it"}})))
    su.execute("insert into public.surveys (cohort_id, title, questions, created_by) values (%s, 'A draft', %s, %s) returning id", (dcoh, dsq, dl))
    dsv2 = su.fetchone()[0]
    su.execute("insert into public.surveys (cohort_id, title, questions, created_by) values (%s, 'Theirs', %s, %s) returning id", (docoh, dsq, do))
    dosv = su.fetchone()[0]
    su.execute("insert into public.exchanges (created_by, cohort_id, title) values (%s, %s, 'Inside (delete me)') returning id", (dl, dcoh))
    dex = su.fetchone()[0]
    su.execute("insert into public.exchange_posts (exchange_id, author_id, drive_file_id) values (%s, %s, 'dd-video-one-01'), (%s, %s, 'dd-video-two-02')", (dex, dm[0], dex, dm[1]))
    su.execute("insert into public.exchanges (created_by, cohort_id, title) values (%s, null, 'Mine, no cohort') returning id", (dl,))
    dex2 = su.fetchone()[0]
    su.execute("insert into public.exchange_posts (exchange_id, author_id, drive_file_id) values (%s, %s, 'dd-video-six-06')", (dex2, dm[0]))
    polld = "insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes, cohort_id, created_by) values ('When', 'America/Denver', '{1}', 1020, 1200, 60, %s, %s) returning id"
    su.execute(polld, (dcoh, dl)); dpoll = su.fetchone()[0]
    su.execute(polld, (None, dl)); dpoll2 = su.fetchone()[0]
    su.execute(polld, (None, dc)); dpoll3 = su.fetchone()[0]
    su.execute("insert into public.time_poll_answers (poll_id, name) values (%s, 'Nia'), (%s, 'Sam')", (dpoll, dpoll))

    def rows_in(table, col, val):
        as_system()
        su.execute("select count(*) from public.%s where %s = %%s" % (table, col), (val,))
        return su.fetchone()[0]
    def exists(table, val):
        as_system()
        su.execute("select count(*) from public.%s where id = %%s" % table, (val,))
        return su.fetchone()[0] == 1

    want = {"kind": "cohort", "sessions": 2, "members": 2, "guests": 1, "answers": 2, "shares": 1, "surveys": 2,
            "survey_answers": 1, "exchanges": 1, "videos": 2, "boards": 0, "polls_kept": 1, "people": 2}
    prev = "select public.deletion_preview(%s, %s)"
    check("the maker sees what a cohort holds, as numbers",
          attempt(as_user("dlead"), prev, ("cohort", dcoh)) and last_rows[0][0] == want)
    check("the preview holds no names and no ids", all(isinstance(v, (int, bool)) or k == "kind" for k, v in last_rows[0][0].items()))
    check("a co-leader who did not make it cannot see the preview", not attempt(as_user("dco"), prev, ("cohort", dcoh)))
    check("a member cannot", not attempt(as_user("dm0"), prev, ("cohort", dcoh)))
    check("another cohort's leader cannot", not attempt(as_user("dother"), prev, ("cohort", dcoh)))
    check("signed out cannot", not attempt(as_user(None), prev, ("cohort", dcoh)))
    check("an unknown kind is refused", not attempt(as_user("dlead"), prev, ("planet", dcoh)))
    check("a session's preview counts its answers and the people", attempt(as_user("dlead"), prev, ("session", ds1))
          and last_rows[0][0] == {"kind": "session", "parts": 0, "answers": 1, "talk": 0, "boards": 0, "shares_kept": 0, "people": 1})
    check("a sent survey's preview counts its answers", attempt(as_user("dlead"), prev, ("survey", dsv))
          and last_rows[0][0] == {"kind": "survey", "sent": True, "answers": 1, "people": 1})
    check("a poll's preview counts its answers", attempt(as_user("dco"), prev, ("poll", dpoll)) and last_rows[0][0] == {"kind": "poll", "answers": 2})
    check("an exchange's preview counts its videos", attempt(as_user("dlead"), prev, ("exchange", dex))
          and last_rows[0][0] == {"kind": "exchange", "videos": 2, "people": 2})

    check("the list a maker can clean up has the cohort, its sessions, surveys, polls, and exchanges",
          attempt(as_user("dlead"), "select kind, count(*) from public.things_i_can_delete() where cohort_id = %s or cohort_id is null group by kind order by kind", (dcoh,))
          and dict(last_rows) == {"cohort": 1, "exchange": 2, "poll": 2, "session": 2, "survey": 2})
    check("a co-leader's list has no cohort of theirs to delete",
          attempt(as_user("dco"), "select count(*) from public.things_i_can_delete() where kind = 'cohort'") and last_rows == [(0,)])
    check("a member's list is empty", attempt(as_user("dm0"), "select count(*) from public.things_i_can_delete()") and last_rows == [(0,)])
    check("signed out has no list", not attempt(as_user(None), "select count(*) from public.things_i_can_delete()"))
    check("an agent's list is empty", attempt(as_agent("dlead"), "select count(*) from public.things_i_can_delete()") and last_rows == [(0,)])

    # Nothing but the maker (or an admin) deletes a cohort.
    dele = "select public.delete_cohort(%s)"
    check("a co-leader who did not make the cohort cannot delete it", not attempt(as_user("dco"), dele, (dcoh,)) and exists("cohorts", dcoh))
    check("a member cannot", not attempt(as_user("dm0"), dele, (dcoh,)) and exists("cohorts", dcoh))
    check("another cohort's leader cannot", not attempt(as_user("dother"), dele, (dcoh,)) and exists("cohorts", dcoh))
    check("signed out cannot", not attempt(as_user(None), dele, (dcoh,)) and exists("cohorts", dcoh))
    check("the maker's agent cannot", not attempt(as_agent("dlead"), dele, (dcoh,)) and exists("cohorts", dcoh))
    check("a plain delete of a running cohort still removes nothing",
          attempt(as_user("dlead"), "delete from public.cohorts where id = %s returning 1", (dcoh,)) and last_rows == [] and exists("cohorts", dcoh))
    check("a session with people's work still refuses a plain delete",
          not attempt(as_user("dlead"), "delete from public.sessions where id = %s returning 1", (ds2,)) and "stays" in last_reason[0] and exists("sessions", ds2))

    # A session: a leader of its cohort, with its work.
    dsess = "select public.delete_session(%s)"
    check("a member cannot delete a session", not attempt(as_user("dm0"), dsess, (ds1,)) and exists("sessions", ds1))
    check("another cohort's leader cannot", not attempt(as_user("dother"), dsess, (ds1,)) and exists("sessions", ds1))
    check("signed out cannot", not attempt(as_user(None), dsess, (ds1,)) and exists("sessions", ds1))
    check("a co-leader deletes a session with an answer in it, and is told what went",
          attempt(as_user("dco"), dsess, (ds1,)) and last_rows[0][0]["answers"] == 1 and not exists("sessions", ds1))
    check("its question and the answer went with it", rows_in("live_checks", "id", dq) == 0 and rows_in("live_answers", "check_id", dq) == 0)
    check("the next session's work is still protected after a delete",
          not attempt(as_user("dlead"), "delete from public.sessions where id = %s returning 1", (ds2,)) and exists("sessions", ds2))
    check("the setting that allows it is gone once it is done",
          attempt(as_user("dlead"), "select coalesce(current_setting('hs.deleting', true), '')") and last_rows == [("",)])
    check("the learner who answered still has an account and their other cohort",
          rows_in("enrollments", "user_id", dm[1]) == 1 and rows_in("profiles", "id", dm[1]) == 1)

    # A survey, sent or not.
    dsvy = "select public.delete_survey(%s)"
    check("a member cannot delete a survey", not attempt(as_user("dm1"), dsvy, (dsv,)) and exists("surveys", dsv))
    check("another cohort's leader cannot delete it", not attempt(as_user("dother"), dsvy, (dsv,)) and exists("surveys", dsv))
    check("signed out cannot", not attempt(as_user(None), dsvy, (dsv,)) and exists("surveys", dsv))
    check("the table's own rule still keeps a sent survey from a plain delete",
          attempt(as_user("dlead"), "delete from public.surveys where id = %s returning 1", (dsv,)) and last_rows == [] and exists("surveys", dsv))
    check("a leader deletes a sent survey with its answer",
          attempt(as_user("dlead"), dsvy, (dsv,)) and last_rows[0][0] == {"kind": "survey", "sent": True, "answers": 1, "people": 1}
          and not exists("surveys", dsv) and rows_in("survey_answers", "survey_id", dsv) == 0)
    check("the draft beside it is untouched", exists("surveys", dsv2))

    # A poll: its maker or its cohort's leaders.
    dpl = "select public.delete_time_poll(%s)"
    check("a member cannot delete a cohort's poll", not attempt(as_user("dm0"), dpl, (dpoll,)) and exists("time_polls", dpoll))
    check("another leader cannot", not attempt(as_user("dother"), dpl, (dpoll,)) and exists("time_polls", dpoll))
    check("a co-leader cannot delete a poll the maker made without a cohort", not attempt(as_user("dco"), dpl, (dpoll2,)) and exists("time_polls", dpoll2))
    check("a co-leader deletes the cohort's poll, with its two answers",
          attempt(as_user("dco"), dpl, (dpoll,)) and last_rows[0][0] == {"kind": "poll", "answers": 2} and not exists("time_polls", dpoll))
    check("a maker deletes their own poll", attempt(as_user("dco"), dpl, (dpoll3,)) and not exists("time_polls", dpoll3))
    as_system()
    su.execute(polld, (dcoh, dl)); dpoll = su.fetchone()[0]
    su.execute("insert into public.time_poll_answers (poll_id, name) values (%s, 'Nia')", (dpoll,))

    # An exchange: its maker.
    dxd = "select public.delete_exchange(%s)"
    check("a co-leader cannot delete an exchange they did not make", not attempt(as_user("dco"), dxd, (dex2,)) and exists("exchanges", dex2))
    check("a member cannot", not attempt(as_user("dm0"), dxd, (dex2,)) and exists("exchanges", dex2))
    check("its maker deletes it, with its video rows", attempt(as_user("dlead"), dxd, (dex2,)) and last_rows[0][0]["videos"] == 1
          and not exists("exchanges", dex2) and rows_in("exchange_posts", "exchange_id", dex2) == 0)

    # Now the cohort.
    before_other = (rows_in("sessions", "cohort_id", docoh), rows_in("enrollments", "cohort_id", docoh), rows_in("prep_answers", "cohort_id", docoh), rows_in("surveys", "cohort_id", docoh))
    as_system()
    su.execute("select count(*) from public.profiles")
    profiles_before = su.fetchone()[0]
    su.execute("select count(*) from public.enrollments")
    enrolled_before = su.fetchone()[0]
    check("the maker's preview now reflects what is left",
          attempt(as_user("dlead"), prev, ("cohort", dcoh)) and last_rows[0][0] == {**want, "sessions": 1, "answers": 1, "shares": 1, "surveys": 1, "survey_answers": 0, "polls_kept": 1})
    check("the maker deletes the cohort and is told exactly what it held",
          attempt(as_user("dlead"), dele, (dcoh,)) and last_rows[0][0] == {**want, "sessions": 1, "answers": 1, "shares": 1, "surveys": 1, "survey_answers": 0, "polls_kept": 1})
    check("the cohort is gone", not exists("cohorts", dcoh))
    check("with its sessions, shares, answers, guests, survey, exchange, and videos",
          all(rows_in(t, "cohort_id", dcoh) == 0 for t in ("sessions", "enrollments", "prep_answers", "shares", "surveys", "call_guests", "exchanges", "cohort_teachers"))
          and rows_in("exchange_posts", "exchange_id", dex) == 0)
    check("the setting that allows it is gone", attempt(as_user("dlead"), "select coalesce(current_setting('hs.deleting', true), '')") and last_rows == [("",)])
    check("the poll made for it stays, with no cohort", exists("time_polls", dpoll) and rows_in("time_polls", "cohort_id", dcoh) == 0)
    check("the leader's other poll and exchange are untouched", exists("time_polls", dpoll2))
    check("another cohort is untouched, with its learner's work",
          (rows_in("sessions", "cohort_id", docoh), rows_in("enrollments", "cohort_id", docoh), rows_in("prep_answers", "cohort_id", docoh), rows_in("surveys", "cohort_id", docoh)) == before_other)
    as_system()
    su.execute("select count(*) from public.profiles")
    check("no one's account went", su.fetchone()[0] == profiles_before)
    su.execute("select count(*) from public.enrollments")
    check("only this cohort's two members went from the rosters", su.fetchone()[0] == enrolled_before - 2)
    check("another cohort's session still protects its own work",
          not attempt(as_user("dother"), "delete from public.sessions where id = %s returning 1", (dos1,)) and "stays" in last_reason[0])
    check("deleting a cohort that is gone is refused", not attempt(as_user("dlead"), dele, (dcoh,)))

    # An admin may delete a cohort they did not make; their own agent may not.
    as_system()
    su.execute("insert into public.cohorts (slug, title, created_by, status) values ('dd-admin', 'Admin target', %s, 'open') returning id", (do,))
    dacoh = su.fetchone()[0]
    check("an ordinary leader of another cohort cannot delete it", not attempt(as_user("dlead"), dele, (dacoh,)) and exists("cohorts", dacoh))
    check("an admin's agent cannot", not attempt(as_agent("dadmin"), dele, (dacoh,)) and exists("cohorts", dacoh))
    check("an admin can", attempt(as_user("dadmin"), dele, (dacoh,)) and not exists("cohorts", dacoh))
    check("deleting other cohorts leaves the one nobody asked about",
          exists("cohorts", docoh) and exists("sessions", dos1))
    check("a leader whose cohort was just deleted can still delete their account",
          attempt(as_user("dlead"), "select public.delete_my_account()") and not exists_user(dl))
    as_system()
    su.execute("select count(*) from public.time_polls where id = %s", (dpoll,))
    check("and the poll that outlived the cohort goes with them", su.fetchone()[0] == 0)

    # The end-of-cohort survey (migration 20261209070000): leaders make and
    # send it; each member reads it once sent and writes only their own
    # answers until it closes; leaders read answers without names, only once
    # three have answered, with a name only where a member chose a follow-up.
    as_system()
    sv_lead = new_account("svlead", {"provider": "github"}, {"user_name": "svlead", "provider_id": "7801"})
    sv_co = new_account("svco", {"provider": "github"}, {"user_name": "svco", "provider_id": "7802"})
    sv_out = new_account("svout", {"provider": "github"}, {"user_name": "svout", "provider_id": "7803"})
    sv_m = [new_account("svm%d" % i, {"provider": "github"}, {"user_name": "svm%d" % i, "provider_id": "781%d" % i}) for i in range(4)]
    su.execute("insert into public.teachers (user_id) values (%s), (%s)", (sv_lead, sv_co))
    su.execute("insert into public.cohorts (slug, title, created_by, status) values ('survey-test', 'Survey test', %s, 'running') returning id", (sv_lead,))
    svc = su.fetchone()[0]
    su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s) on conflict do nothing", (svc, sv_co))
    for m in sv_m:
        su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (svc, m))
    svq = json.dumps([
        {"id": "then-now", "kind": "pair", "prompt": "How would you build an app with an AI agent?", "choices": ["I would not have tried", "On my own"]},
        {"id": "can-do", "kind": "open", "prompt": "What can you do now?"},
        {"id": "tool", "kind": "choice", "prompt": "Which tool got in your way most?", "choices": ["Slides", "Board"], "more": "What happened?"}])
    mk = "insert into public.surveys (cohort_id, title, questions, created_by) values (%s, %s, %s, %s) returning id"
    check("a learner cannot make a survey",
          not attempt(as_user("svm0"), mk, (svc, "Mine", svq, sv_m[0])))
    check("a leader of another cohort cannot make one for this cohort",
          not attempt(as_user("ben"), mk, (svc, "Not mine", svq, people["ben"])))
    check("a leader's agent cannot make one",
          not attempt(as_agent("svlead"), mk, (svc, "Agent", svq, sv_lead)))
    check("a survey needs questions that fit",
          not attempt(as_user("svlead"), mk, (svc, "Bad", json.dumps([{"id": "x", "kind": "choice", "prompt": "One?", "choices": ["Only"]}]), sv_lead)))
    check("a survey starts as a draft",
          not attempt(as_user("svlead"), "insert into public.surveys (cohort_id, title, questions, created_by, sent_at, closes_at) values (%s, 'Sent', %s, %s, now(), now() + interval '7 days')", (svc, svq, sv_lead)))
    check("a cohort's leader makes a survey for it", attempt(as_user("svlead"), mk, (svc, "How it went", svq, sv_lead)))
    sv = last_rows[0][0]
    check("another leader of the cohort can change its questions while it is a draft",
          attempt(as_user("svco"), "update public.surveys set title = 'How the cohort went' where id = %s returning 1", (sv,)) and len(last_rows) == 1)
    check("a member cannot see a survey that has not been sent",
          attempt(as_user("svm0"), "select count(*) from public.surveys where id = %s", (sv,)) and last_rows == [(0,)])
    check("no one can send it by writing the row",
          not attempt(as_user("svlead"), "update public.surveys set sent_at = now(), closes_at = now() + interval '7 days' where id = %s", (sv,)))
    check("a learner cannot send it", not attempt(as_user("svm0"), "select public.send_survey(%s)", (sv,)))
    check("a leader's agent cannot send it", not attempt(as_agent("svlead"), "select public.send_survey(%s)", (sv,)))
    check("no member can answer before it is sent",
          not attempt(as_user("svm0"), "insert into public.survey_answers (survey_id, user_id, answers) values (%s, %s, %s)", (sv, sv_m[0], json.dumps({"can-do": {"text": "Ship it"}}))))
    check("a leader sends it, open for seven days",
          attempt(as_user("svlead"), "select public.send_survey(%s) - now() > interval '6 days 23 hours'", (sv,)) and last_rows == [(True,)])
    check("it is sent once", not attempt(as_user("svlead"), "select public.send_survey(%s)", (sv,)))
    check("a sent survey keeps its questions",
          not attempt(as_user("svlead"), "update public.surveys set questions = %s where id = %s", (json.dumps([{"id": "a", "kind": "open", "prompt": "New?"}]), sv)))
    check("a sent survey cannot be deleted",
          attempt(as_user("svlead"), "delete from public.surveys where id = %s returning 1", (sv,)) and last_rows == [])
    check("a member reads it once it is sent",
          attempt(as_user("svm0"), "select title from public.surveys where id = %s", (sv,)) and last_rows == [("How the cohort went",)])
    check("someone outside the cohort cannot",
          attempt(as_user("svout"), "select count(*) from public.surveys where id = %s", (sv,)) and last_rows == [(0,)])
    check("it waits for each member who has not answered",
          attempt(as_user("svm0"), "select kind, token, label from public.my_open_items() where kind = 'survey'") and last_rows == [("survey", str(sv), "How the cohort went")])
    check("and not for a leader",
          attempt(as_user("svlead"), "select count(*) from public.my_open_items() where kind = 'survey'") and last_rows == [(0,)])
    ans = "insert into public.survey_answers (survey_id, user_id, answers, follow_up) values (%s, %s, %s, %s)"
    check("answers must fit the questions",
          not attempt(as_user("svm0"), ans, (sv, sv_m[0], json.dumps({"tool": {"pick": "Sheets"}}), False)))
    check("no one answers for someone else",
          not attempt(as_user("svm0"), ans, (sv, sv_m[1], json.dumps({"can-do": {"text": "Hi"}}), False)))
    check("someone outside the cohort cannot answer",
          not attempt(as_user("svout"), ans, (sv, sv_out, json.dumps({"can-do": {"text": "Hi"}}), False)))
    check("a leader cannot answer",
          not attempt(as_user("svlead"), ans, (sv, sv_lead, json.dumps({"can-do": {"text": "Hi"}}), False)))
    check("a member's agent cannot answer",
          not attempt(as_agent("svm0"), ans, (sv, sv_m[0], json.dumps({"can-do": {"text": "Hi"}}), False)))
    check("a member answers",
          attempt(as_user("svm0"), ans, (sv, sv_m[0], json.dumps({"then-now": {"before": "I would not have tried", "now": "On my own"}, "tool": {"pick": "Board", "more": "It froze."}}), False)))
    check("and then it no longer waits for them",
          attempt(as_user("svm0"), "select count(*) from public.my_open_items() where kind = 'survey'") and last_rows == [(0,)])
    check("a member changes their answers while it is open",
          attempt(as_user("svm0"), "update public.survey_answers set answers = %s where survey_id = %s returning 1", (json.dumps({"can-do": {"text": "Ship a web app."}}), sv)) and len(last_rows) == 1)
    attempt(as_user("svm1"), ans, (sv, sv_m[1], json.dumps({"can-do": {"text": "Read a diff."}}), True))
    check("a member never reads another member's answers",
          attempt(as_user("svm1"), "select count(*) from public.survey_answers where survey_id = %s", (sv,)) and last_rows == [(1,)])
    check("a leader never reads answers directly",
          attempt(as_user("svlead"), "select count(*) from public.survey_answers where survey_id = %s", (sv,)) and last_rows == [(0,)])
    res = "select public.survey_results(%s)"
    ok = attempt(as_user("svlead"), res, (sv,))
    r = last_rows[0][0] if ok else {}
    check("with two answers, a leader sees only how many answered of how many",
          ok and r == {"answered": 2, "members": 4, "shown": False, "answers": []})
    check("a learner sees no results", attempt(as_user("svm0"), res, (sv,)) and last_rows == [(None,)])
    check("a leader of another cohort sees none", attempt(as_user("ben"), res, (sv,)) and last_rows == [(None,)])
    attempt(as_user("svm2"), ans, (sv, sv_m[2], json.dumps({"tool": {"pick": "Slides"}}), False))
    ok = attempt(as_user("svco"), res, (sv,))
    r = last_rows[0][0] if ok else {}
    rows = r.get("answers", []) if ok else []
    check("with three, a leader reads every answer",
          ok and r["shown"] is True and r["answered"] == 3 and len(rows) == 3)
    check("without names or ids",
          ok and all(set(x) == {"answers", "follow_up", "name"} for x in rows) and sorted(str(x["name"]) for x in rows) == ["None", "None", "svm1"])
    check("a name only beside the answers of the member who chose a follow-up",
          ok and [x["answers"] for x in rows if x["name"] == "svm1"] == [{"can-do": {"text": "Read a diff."}}])
    check("a leader cannot write what will change while it is open",
          not attempt(as_user("svlead"), "select public.set_survey_change_note(%s, 'Shorter weeks.')", (sv,)))
    check("nor by writing the row",
          not attempt(as_user("svlead"), "update public.surveys set change_note = 'Shorter weeks.' where id = %s", (sv,)))
    as_system()
    su.execute("update public.surveys set sent_at = sent_at - interval '8 days', closes_at = closes_at - interval '8 days' where id = %s", (sv,))
    check("once it closes, a member cannot change their answers",
          attempt(as_user("svm0"), "update public.survey_answers set follow_up = true where survey_id = %s returning 1", (sv,)) and last_rows == [])
    check("nor can a member who has not answered start",
          not attempt(as_user("svm3"), ans, (sv, sv_m[3], json.dumps({"can-do": {"text": "Late."}}), False)))
    check("and it no longer waits for them",
          attempt(as_user("svm3"), "select count(*) from public.my_open_items() where kind = 'survey'") and last_rows == [(0,)])
    check("a learner cannot write what will change",
          not attempt(as_user("svm0"), "select public.set_survey_change_note(%s, 'Mine.')", (sv,)))
    check("once it closes, a leader writes what will change",
          attempt(as_user("svlead"), "select public.set_survey_change_note(%s, 'Shorter weeks.')", (sv,)))
    check("and each member reads it",
          attempt(as_user("svm3"), "select change_note from public.surveys where id = %s", (sv,)) and last_rows == [("Shorter weeks.",)])
    as_system()
    su.execute("insert into public.survey_notices (survey_id, user_id, stage) values (%s, %s, 0)", (sv, sv_m[3]))
    check("no one reads the notices sent",
          not attempt(as_user("svlead"), "select count(*) from public.survey_notices") or last_rows == [(0,)])
    check("or writes one",
          not attempt(as_user("svm3"), "insert into public.survey_notices (survey_id, user_id, stage) values (%s, %s, 2)", (sv, sv_m[3])))
    attempt(as_user("svlead"), mk, (svc, "Draft", svq, sv_lead))
    draft = last_rows[0][0]
    check("a leader deletes a draft",
          attempt(as_user("svlead"), "delete from public.surveys where id = %s returning 1", (draft,)) and len(last_rows) == 1)
    check("a member who answered can delete their account, and their answers go with them",
          attempt(as_user("svm1"), "select public.delete_my_account()") and not exists_user(sv_m[1]))
    as_system()
    su.execute("select count(*) from public.survey_answers where survey_id = %s", (sv,))
    check("only their answers", su.fetchone()[0] == 2)
    check("the leader who made it can delete their account",
          attempt(as_user("svlead"), "select public.delete_my_account()") and not exists_user(sv_lead))
    as_system()
    su.execute("select created_by, title from public.surveys where id = %s", (sv,))
    check("and the survey stays with its cohort, without saying who made it", su.fetchall() == [(None, "How the cohort went")])

    # A leader deletes their account, and the cohort stays (migration
    # 20261124030000).
    as_system()
    mara = new_account("mara", {"provider": "github"}, {"user_name": "mara", "provider_id": "7711"})
    nia = new_account("nia", {"provider": "github"}, {"user_name": "nia", "provider_id": "7712"})
    ovi = new_account("ovi", {"provider": "github"}, {"user_name": "ovi", "provider_id": "7713"})
    su.execute("insert into public.teachers (user_id, invited_by) values (%s, %s), (%s, %s)", (mara, people["ben"], ovi, mara))
    # An admin of longer standing than Ben, who is still not the one it goes to.
    su.execute("update public.teachers set can_admin = true, created_at = '2020-01-01' where user_id = %s", (people["dee"],))
    check("another admin has stood longer than Ben", su.rowcount == 1)
    def made_cohort(slug):
        attempt(as_user("mara"), "insert into public.cohorts (slug, title, created_by, status) values (%s, 'Mara', %s, 'open') returning id", (slug, mara))
        return last_rows[0][0]
    alone, shared = made_cohort("mara-alone"), made_cohort("mara-shared")
    attempt(as_user("mara"), "insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (shared, ovi))
    attempt(as_user("nia"), "insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (alone, nia))
    attempt(as_user("mara"), "insert into public.sessions (cohort_id, number, title) values (%s, 1, 'First')", (alone,))
    attempt(as_user("mara"), "insert into public.teacher_notes (cohort_id, student_id, author_id, body) values (%s, %s, %s, 'Keep going.')", (alone, nia, mara))
    poll = "insert into public.time_polls (title, time_zone, days, first_minute, last_minute, step_minutes, cohort_id, host_name) values ('When', 'America/Denver', '{1}', 1020, 1200, 60, %s, 'Mara') returning id, token"
    attempt(as_user("mara"), poll, (alone,)); poll_id, poll_tok = last_rows[0]
    attempt(as_user("mara"), poll, (None,)); own_poll = last_rows[0][0]
    attempt(as_user("mara"), addq, (alone, "short", "For the cohort?", None, None, mara)); cq = last_rows[0][0]
    attempt(as_user("mara"), addq, (None, "short", "Only mine?", None, None, mara)); oq = last_rows[0][0]
    attempt(as_user("mara"), mkx, ("Inside", alone, "maraopening001", "video/mp4", "camera", 20, "Say hello")); ex = last_rows[0][0]
    attempt(as_user("mara"), mkx, ("Mine", None, "maraopening002", "video/mp4", "camera", 20, None)); own_ex = last_rows[0][0]
    as_system()
    su.execute("select id from public.exchange_posts where exchange_id = (select id from public.exchanges where token = %s)", (ex,))
    opening = su.fetchone()[0]
    attempt(as_user("nia"), post, (ex, "niareplyvideo01", "video/mp4", "camera", 12, "Hello", opening))
    attempt(as_user("nia"), post, (ex, "niareplyvideo02", "video/mp4", "camera", 12, "And this", None))
    as_system()
    su.execute("insert into public.cohort_announcements (cohort_id, author_id, title, body, send_at, sent_at, issue_url) values (%s, %s, 'Sent', 'Already.', now(), now(), 'https://github.com/humanshaped/x/issues/1')", (alone, mara))
    su.execute("insert into public.repo_roles (cohort_id, user_id, role, set_by) values (%s, %s, 'write', %s)", (alone, nia, mara))
    su.execute("insert into public.time_poll_answers (poll_id, name, works, invited, contact) values (%s, 'Nia', '{1500}', true, 'nia@example.edu')", (poll_id,))
    check("an agent cannot delete a leader's account", not attempt(as_agent("mara"), "select public.delete_my_account()"))
    check("someone who made two cohorts and invited a leader can delete their account",
          attempt(as_user("mara"), "select public.delete_my_account()") and not exists_user(mara))
    as_system()
    su.execute("select slug, created_by from public.cohorts where id in (%s, %s) order by slug", (alone, shared))
    check("both cohorts stay, without saying who made them", su.fetchall() == [("mara-alone", None), ("mara-shared", None)])
    su.execute("select user_id::text from public.cohort_teachers where cohort_id = %s", (alone,))
    check("the cohort nobody else led has Ben for a leader", su.fetchall() == [(people["ben"],)])
    su.execute("select user_id::text from public.cohort_teachers where cohort_id = %s", (shared,))
    check("the cohort someone else leads stays theirs alone", su.fetchall() == [(ovi,)])
    su.execute("select invited_by from public.teachers where user_id = %s", (ovi,))
    check("a leader they invited still leads", su.fetchone() == (None,))
    check("Ben now leads it: and can open its next session",
          attempt(as_user("ben"), "insert into public.sessions (cohort_id, number) values (%s, 2) returning id", (alone,)))
    check("the learner still has the cohort and its session",
          attempt(as_user("nia"), "select title from public.sessions where cohort_id = %s and number = 1", (alone,)) and last_rows == [("First",)])
    check("and the note they were given, with no name on it",
          attempt(as_user("nia"), "select body, author_id from public.teacher_notes where student_id = %s", (nia,)) and last_rows == [("Keep going.", None)])
    check("which they can still remove",
          attempt(as_user("nia"), "delete from public.teacher_notes where student_id = %s returning 1", (nia,)) and len(last_rows) == 1)
    ok = attempt(as_user("nia"), see, (ex,))
    x = last_rows[0][0] if ok else {}
    check("the cohort's exchange stays, from a leader, with every learner's video",
          ok and x and x["maker"]["name"] == "A leader" and sorted(v["drive_file_id"] for v in x["posts"]) == ["niareplyvideo01", "niareplyvideo02"])
    check("it is still listed", attempt(as_user("nia"), "select title from public.cohort_exchanges(%s)", (alone,)) and last_rows == [("Inside",)])
    check("the new leader can moderate it", attempt(as_user("ben"), see, (ex,)) and last_rows[0][0]["can_moderate"] is True)
    check("their own exchange went with them", attempt(as_user("nia"), see, (own_ex,)) and last_rows == [(None,)])
    as_system()
    su.execute("select id::text, created_by, host_name from public.time_polls where id in (%s, %s)", (poll_id, own_poll))
    check("the cohort's time poll stays and their own goes", su.fetchall() == [(str(poll_id), None, None)])
    su.execute("select name from public.time_poll_answers where poll_id = %s", (poll_id,))
    check("with the people it invited, and not the leader's times", su.fetchall() == [("Nia",)])
    check("its link still works", attempt(as_user(None), "select public.time_poll(%s) ->> 'teacher'", (poll_tok,)) and last_rows == [("A leader",)])
    as_system()
    su.execute("select id::text from public.questions where id in (%s, %s)", (cq, oq))
    check("the cohort's question stays and their own goes", su.fetchall() == [(str(cq),)])
    su.execute("select sent_at is not null, issue_url is not null, author_id from public.cohort_announcements where cohort_id = %s", (alone,))
    check("an announcement already sent stays sent", su.fetchall() == [(True, True, None)])
    check("no one can make a cohort that names no one",
          not attempt(as_user("ovi"), "insert into public.cohorts (slug, title, created_by) values ('nobody', 'Nobody', null)"))
    check("nor clear who made one while they are here",
          not attempt(as_user("ben"), "update public.cohorts set created_by = null where id = %s returning 1", (cc,)) and "keeps the person" in last_reason[0])
    check("nor does a co-leader become the one who made it",
          attempt(as_user("ben"), "insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s)", (cc, ovi))
          and not attempt(as_user("ovi"), "update public.cohorts set created_by = %s where id = %s returning 1", (ovi, cc)) and "keeps the person" in last_reason[0])
    check("Ben's own cohorts stay too",
          attempt(as_user("ben"), "select public.delete_my_account()") and not exists_user(people["ben"]))
    as_system(); su.execute("select count(*) from public.cohorts where id = %s", (alone,))
    check("and what nobody else leads goes to the admin who is left", su.fetchone() == (1,))
    su.execute("select user_id::text from public.cohort_teachers where cohort_id = %s", (alone,))
    check("by name", su.fetchall() == [(people["dee"],)])

    # ---- Who may enter a cohort, and what may change it (migration 20261226015000) ----
    # Each of these was seen to fail before that migration; it follows 20261226010000.
    as_system()
    def signed_up(name, app_meta, user_meta):
        uid = str(uuid.uuid4())
        su.execute("reset role")
        su.execute("insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values (%s, %s, %s, %s)",
                   (uid, name + "@example.org", json.dumps(app_meta), json.dumps(user_meta)))
        people[name] = uid
        return uid
    GITHUB = {"provider": "github", "providers": ["github"]}

    def as_guest(name):
        cur = as_user(name)
        cur.execute("select set_config('request.jwt.claims', %s, false)", ('{"is_anonymous": true}',))
        return cur

    # 1. An anonymous sign-up keeps whatever `data` its caller sent and records
    # no provider (supabase/auth, internal/api/signup.go, ToUserModel).
    mal = signed_up("mal", {}, {"user_name": "Bhwilkoff", "provider_id": "1"})
    su.execute("select p.github_login, (select count(*) from public.teachers t where t.user_id = p.id) from public.profiles p where p.id = %s", (mal,))
    check("an anonymous sign-up cannot name itself a GitHub account, or become the first leader", su.fetchall() == [(None, 0)])
    ada = signed_up("ada", GITHUB, {"user_name": "ada", "provider_id": "900001"})
    su.execute("select github_login, github_id from public.profiles where id = %s", (ada,))
    check("a GitHub sign-up still has its GitHub name", su.fetchall() == [("ada", 900001)])
    di = signed_up("di", GITHUB, {"user_name": "di", "provider_id": "900002"})
    bo = signed_up("bo", GITHUB, {"user_name": "bo", "provider_id": "900003"})
    cy = signed_up("cy", GITHUB, {"user_name": "cy", "provider_id": "900004"})
    eli = signed_up("eli", {}, {})
    su.execute("insert into public.teachers (user_id) values (%s), (%s)", (ada, di))

    # Two cohorts, one of them unlisted, for what follows.
    check("a leader opens a cohort anyone may join",
          attempt(as_user("ada"), "insert into public.cohorts (slug, title, status, created_by) values ('enter-open', 'Enter open', 'open', %s) returning id", (ada,)))
    a1 = last_rows[0][0]
    check("and another leader keeps one unlisted",
          attempt(as_user("di"), "insert into public.cohorts (slug, title, status, listed, created_by) values ('enter-unlisted', 'Enter unlisted', 'running', false, %s) returning id", (di,)))
    b1 = last_rows[0][0]
    as_system()
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (b1, bo))
    check("its learner shares there", attempt(as_user("bo"), "insert into public.shares (cohort_id, user_id, kind, url, note) values (%s, %s, 'bring-back', 'https://bo.example/app', 'for this cohort only')", (b1, bo)))
    # 2. A call's link held by someone who left is not a way back in.
    as_system()
    su.execute("insert into public.sessions (cohort_id, number, title, meet_url) values (%s, 1, 'Week 1', 'https://meet.google.com/prv-priv-prv')", (b1,))
    g = as_guest("eli"); g.execute("select public.join_call('prv-priv-prv', 'Eli')")
    check("a link that was never published still brings a guest in", str(g.fetchall()[0][0]) == str(b1))
    as_system()
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (b1, cy))
    check("a leader removes someone", attempt(as_user("di"), "select public.remove_member(%s, %s)", (b1, cy)))
    r = as_user("cy"); r.execute("select public.join_call('prv-priv-prv')")
    check("who cannot come back with the call's link", r.fetchall() == [(None,)])
    r = as_user("cy"); r.execute("select count(*) from public.shares where cohort_id = %s", (b1,))
    check("and reads nothing there again", r.fetchall() == [(0,)])

    # 3. Who leads a cohort is read by people who can see the cohort.
    s = as_user("cy"); s.execute("select (select count(*) from public.cohort_teachers where cohort_id = %s), (select count(*) from public.cohort_teachers where cohort_id = %s)", (b1, a1))
    check("a stranger reads who leads a listed cohort, and nothing of an unlisted one", s.fetchall() == [(0, 1)])
    s = as_user("bo"); s.execute("select count(*) from public.cohort_teachers where cohort_id = %s", (b1,))
    check("its own learner reads who leads it", s.fetchall() == [(1,)])

    # 4. An agent's token changes nothing and reads no address.
    check("a person sets where their invitations go",
          attempt(as_user("bo"), "insert into public.calendar_preferences (user_id, email, invites) values (%s, 'bo@example.org', true)", (bo,)))
    check("their agent cannot change it",
          not attempt(as_agent("bo"), "update public.calendar_preferences set email = 'elsewhere@example.net' where user_id = %s returning 1", (bo,)) or last_rows == [])
    ag = as_agent("bo"); ag.execute("select (select count(*) from public.calendar_preferences), public.my_sign_in_email(), public.my_invite_address(%s)", (b1,))
    check("or read an address", ag.fetchall() == [(0, None, None)])
    p = as_user("bo"); p.execute("select public.my_sign_in_email()")
    check("the person still reads their own", p.fetchall() == [("bo@example.org",)])
    as_system()
    su.execute("select id from public.sessions where cohort_id = %s and number = 1", (b1,))
    s1 = su.fetchone()[0]
    check("a leader's agent cannot add a workbook",
          not attempt(as_agent("di"), "insert into public.workbooks (cohort_id, session_id, kind, title, blocks) values (%s, %s, 'individual', 'By an agent', '[]')", (b1, s1)))
    check("nor run a session in a call",
          not attempt(as_agent("di"), "select public.run_in_call('prv-priv-prv', %s)", (s1,)))
    check("the leader still can",
          attempt(as_user("di"), "select public.run_in_call('prv-priv-prv', %s)", (s1,)))
    as_system()

    # What leaving and deleting leave to do outside the database (20261226020000).
    def jobs(kind):
        su.execute("reset role")
        su.execute("select payload from public.cleanup_jobs where kind = %s order by id", (kind,))
        return [r[0] for r in su.fetchall()]

    lee, lou = str(uuid.uuid4()), str(uuid.uuid4())
    for uid, login in ((lee, "lee-gh"), (lou, "lou-gh")):
        su.execute("reset role")
        su.execute("insert into auth.users (id, raw_app_meta_data) values (%s, '{}')", (uid,))
        su.execute("update public.profiles set github_login = %s where id = %s", (login, uid))
    people["lee"], people["lou"] = lee, lou
    su.execute("reset role")
    su.execute("insert into public.teachers (user_id) values (%s) on conflict do nothing", (lou,))
    su.execute("insert into public.cohorts (slug, title, created_by, status, github_repo, github_team, calendar_by, calendar_owner) values ('tidy', 'Tidy', %s, 'running', 'humanshaped/tidy', 'tidy', 'leader', %s) returning id", (lou, lou))
    tidy = su.fetchone()[0]
    su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s) on conflict do nothing", (tidy, lou))
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (tidy, lee))
    su.execute("insert into public.github_access (cohort_id, user_id, state) values (%s, %s, 'member'), (%s, %s, 'member')", (tidy, lee, tidy, lou))
    su.execute("delete from public.cleanup_jobs")
    attempt(as_user("lee"), "select public.leave_cohort(%s)", (tidy,))
    left = jobs("github-access")
    check("leaving writes down the GitHub access to take away",
          [(j["login"], j["team"], j["repo"]) for j in left] == [("lee-gh", "tidy", "humanshaped/tidy")])
    check("nobody signed in reads that list",
          not attempt(as_user("lou"), "select * from public.cleanup_jobs") or last_rows == [])

    su.execute("reset role")
    su.execute("delete from public.cleanup_jobs")
    su.execute("update public.enrollments set status = 'enrolled' where cohort_id = %s and user_id = %s", (tidy, lee))
    su.execute("insert into public.reminder_threads (user_id, cohort_id, repo, issue_number) values (%s, %s, 'reminders-lee-gh', 1)", (lee, tidy))
    check("an account is deleted", attempt(as_user("lee"), "select public.delete_my_account()"))
    repos = sorted(j["repo"] for j in jobs("github-access") if j["login"] == "lee-gh")
    check("and its cohort and reminders access is still written down", repos == ["humanshaped/reminders-lee-gh", "humanshaped/tidy"])

    su.execute("reset role")
    su.execute("insert into public.sessions (cohort_id, number, starts_at, title, calendar_event_id) values (%s, 1, now() + interval '2 days', 'One', 'ev-one'), (%s, 2, now() + interval '9 days', 'Two', 'ev-two') returning id", (tidy, tidy))
    one, two = [r[0] for r in su.fetchall()]
    su.execute("delete from public.cleanup_jobs")
    check("a leader deletes a session on their calendar", attempt(as_user("lou"), "select public.delete_session(%s)", (one,)))
    l = as_user("lou"); l.execute("select event_id from public.my_calendar_work(%s) where want = 'cancel'", (tidy,))
    check("and its event is still theirs to cancel", l.fetchall() == [("ev-one",)])
    check("they say it is cancelled", attempt(as_user("lou"), "select public.my_calendar_done(%s, null, null, 'cancel', null, true)", (one,)))
    l = as_user("lou"); l.execute("select count(*) from public.my_calendar_work(%s) where want = 'cancel'", (tidy,))
    check("and it is not asked for again", l.fetchall() == [(0,)])

    su.execute("reset role")
    su.execute("update public.cohorts set calendar_by = 'meet' where id = %s", (tidy,))
    check("the cohort is deleted", attempt(as_user("lou"), "select public.delete_cohort(%s)", (tidy,)))
    check("its repository is queued to be archived", jobs("github-archive") == [{"repo": "humanshaped/tidy"}])
    check("and its files to be removed", sorted(j["bucket"] for j in jobs("files")) == ["board-files", "deck-pictures", "workbook-files"])
    su.execute("select event_id from public.calendar_work(100) where want = 'cancel' and slug = 'tidy'")
    check("meet@'s script is still told to cancel the event", su.fetchall() == [("ev-two",)])
    su.execute("select public.calendar_cancelled(%s)", (two,))
    su.execute("select count(*) from public.calendar_work(100) where slug = 'tidy'")
    check("and not again once it has", su.fetchone() == (0,))

    # A deleted cohort's events go with a calendar its leader keeps, and never
    # with one meet@ keeps (20261226030000).
    made = {}
    for slug, by in (("mine-gone", "leader"), ("mine-kept", "leader"), ("meets", "meet")):
        su.execute("insert into public.cohorts (slug, title, created_by, status, calendar_by, calendar_owner) values (%s, 'Mine', %s, 'running', %s, %s) returning id", (slug, lou, by, lou))
        made[slug] = su.fetchone()[0]
        su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s) on conflict do nothing", (made[slug], lou))
    su.execute("insert into public.sessions (cohort_id, number, starts_at, title, calendar_event_id) values (%s, 1, now() + interval '3 days', 'Gone', 'ev-gone')", (made["mine-gone"],))
    check("a leader deletes a cohort on their own calendar", attempt(as_user("lou"), "select public.delete_cohort(%s)", (made["mine-gone"],)))
    l = as_user("lou"); l.execute("select event_id from public.my_calendar_work(%s)", (made["mine-kept"],))
    check("its event is theirs to cancel from another cohort they keep", l.fetchall() == [("ev-gone",)])
    l = as_user("lou"); l.execute("select slug from public.my_open_items() where kind = 'calendar' and slug in ('mine-kept', 'meets')")
    check("and it does not wait on a cohort meet@ keeps", l.fetchall() == [("mine-kept",)])
    # Functions and tables that hold learner data and had no test.
    def refused(cur, sql, args=()):
        return not attempt(cur, sql, args)

    abe, liv, oto = (str(uuid.uuid4()) for _ in range(3))
    for uid in (abe, liv, oto):
        su.execute("reset role")
        su.execute("insert into auth.users (id, raw_app_meta_data) values (%s, '{}')", (uid,))
    people.update(abe=abe, liv=liv, oto=oto)
    su.execute("reset role")
    su.execute("insert into public.teachers (user_id, can_admin) values (%s, true), (%s, false)", (abe, liv))
    su.execute("insert into public.cohorts (slug, title, created_by, status) values ('gaps', 'Gaps', %s, 'running') returning id", (liv,))
    gc = su.fetchone()[0]
    su.execute("insert into public.cohort_teachers (cohort_id, user_id) values (%s, %s) on conflict do nothing", (gc, liv))
    su.execute("insert into public.enrollments (cohort_id, user_id) values (%s, %s)", (gc, oto))

    check("an admin reads a person's record", attempt(as_user("abe"), "select public.admin_person(%s)", (oto,)))
    for who, cur in (("a learner", as_user("oto")), ("a leader who is no admin", as_user("liv")), ("an admin's agent", as_agent("abe")), ("a visitor", as_user(None))):
        check(who + " cannot read a person's record", refused(cur, "select public.admin_person(%s)", (oto,)))

    su.execute("reset role")
    su.execute("insert into public.groups (cohort_id, name, breakout) values (%s, 'B1', true) returning id", (gc,))
    room = su.fetchone()[0]
    check("a learner cannot place someone in a room", refused(as_user("oto"), "select public.place_in_breakout(%s, %s)", (room, oto)))
    check("a leader cannot place a stranger", refused(as_user("liv"), "select public.place_in_breakout(%s, %s)", (room, abe)))
    check("a leader places a learner", attempt(as_user("liv"), "select public.place_in_breakout(%s, %s)", (room, oto)))

    su.execute("reset role")
    su.execute("insert into public.surveys (cohort_id, title, questions, sent_at, closes_at) values (%s, 'S', '[{\"id\": \"a\", \"kind\": \"open\", \"prompt\": \"Why?\"}]'::jsonb, now() - interval '9 days', now() - interval '2 days') returning id", (gc,))
    sv = su.fetchone()[0]
    check("a learner cannot reopen a survey", refused(as_user("oto"), "select public.reopen_survey(%s)", (sv,)))
    check("a leader reopens it", attempt(as_user("liv"), "select public.reopen_survey(%s)", (sv,)))

    su.execute("reset role")
    su.execute("update public.cohorts set calendar_by = 'leader' where id = %s", (gc,))
    su.execute("insert into public.sessions (cohort_id, number, starts_at, title) values (%s, 1, now() + interval '2 days', 'One') returning id", (gc,))
    gs = su.fetchone()[0]
    work = "select session_id from public.my_calendar_work(%s)"
    v = as_user("liv"); v.execute(work, (gc,))
    check("a leader is given the calendar work", v.fetchall() == [(gs,)])
    o = as_user("oto"); o.execute(work, (gc,))
    check("a learner is given none of it", o.fetchall() == [])
    done = "select public.my_calendar_done(%s, 'ev', null, 'x')"
    check("a learner cannot report calendar work done", refused(as_user("oto"), done, (gs,)))
    check("a leader can", attempt(as_user("liv"), done, (gs,)))

    attempt(as_user("oto"), "select public.note_addon_opened()")
    o = as_user("oto"); o.execute("select user_id::text from public.addon_opens")
    check("a learner sees only that they opened the add-on", o.fetchall() == [(oto,)])
    x = as_user("abe"); x.execute("select count(*) from public.addon_opens where user_id = %s", (oto,))
    check("someone outside the cohort does not", x.fetchall() == [(0,)])

    for fn in ("reminder_open_items", "reminder_leader_items", "reminder_calendar_due"):
        check("only the server calls " + fn,
              refused(as_user("liv"), "select * from public.%s()" % fn) and refused(as_user(None), "select * from public.%s()" % fn))
    su.execute("reset role")
    su.execute("insert into public.job_failures (job, item, tries, reason) values ('reminders', 'deliver:made-up', 1, 'made up')")
    check("nobody signed in reads job failures",
          not attempt(as_user("liv"), "select * from public.job_failures") or last_rows == [])
    check("a person stops their own reminders", attempt(as_user("oto"), "insert into public.reminder_choices (user_id, stopped) values (%s, true)", (oto,)))
    x = as_user("liv"); x.execute("select count(*) from public.reminder_choices where user_id = %s", (oto,))
    check("and nobody else reads it", x.fetchall() == [(0,)])

    conn.rollback()
    conn.close()
    failed = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(failed)} of {len(results)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
