#!/usr/bin/env python3
"""Put a backup from the watch function (backups/*.json.gz) into a database
that already has every migration applied. Run it on an empty one.

    python3 tools/restore.py backup.json.gz "$DATABASE_URL"

Triggers and foreign keys are off while it loads, so it needs a role that may
set session_replication_role. It prints counts only, never a row.
"""
import gzip
import json
import sys

import psycopg2


def restore(cur, dump):
    """Loads a dump into the open transaction; returns {table: rows}."""
    cur.execute("set session_replication_role = replica")
    counts = {}
    users = dump.get("auth.users", [])
    cur.execute("insert into auth.users (id, email) select id, email from json_populate_recordset(null::auth.users, %s) on conflict (id) do nothing",
                (json.dumps(users),))
    counts["auth.users"] = len(users)
    for table, rows in dump.items():
        if table in ("taken", "auth.users"):
            continue
        cur.execute("""select quote_ident(column_name) from information_schema.columns
                        where table_schema = 'public' and table_name = %s and is_generated = 'NEVER'
                        order by ordinal_position""", (table,))
        cols = ", ".join(r[0] for r in cur.fetchall())
        if not cols:
            raise RuntimeError(f"the backup has a table this database does not: {table}")
        name = 'public."%s"' % table
        cur.execute(f"delete from {name}")
        cur.execute(f"insert into {name} ({cols}) overriding system value select {cols} from json_populate_recordset(null::{name}, %s)",
                    (json.dumps(rows),))
        counts[table] = len(rows)
        # A table that numbers its own rows goes on after the last one.
        cur.execute("""select column_name, pg_get_serial_sequence(%s, column_name) from information_schema.columns
                        where table_schema = 'public' and table_name = %s
                          and pg_get_serial_sequence(%s, column_name) is not null""", (name, table, name))
        for col, seq in cur.fetchall():
            cur.execute(f'select setval(%s, coalesce(max("{col}"), 0) + 1, false) from {name}', (seq,))
    cur.execute("set session_replication_role = origin")
    return counts


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    with gzip.open(sys.argv[1], "rt") as f:
        dump = json.load(f)
    with psycopg2.connect(sys.argv[2]) as conn:
        for table, n in sorted(restore(conn.cursor(), dump).items()):
            print(f"{table}: {n}")


if __name__ == "__main__":
    main()
