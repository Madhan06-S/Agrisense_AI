"""
One-off SQLite migration: allow users.password_hash to be NULL.

The model now stores NULL for accounts that have no password (OTP-only farmer
accounts), but SQLite cannot drop a NOT NULL constraint with ALTER TABLE, so
the users table is rebuilt in place. Safe to re-run: it exits early when the
column is already nullable. A timestamped backup of the database is written
next to it before anything changes.
"""

import shutil
import sqlite3
import sys
import time
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "agrisense.db"

if not DB_PATH.exists():
    print(f"{DB_PATH.name} not found - a fresh database will be created with the nullable column.")
    sys.exit(0)

db = sqlite3.connect(DB_PATH, isolation_level=None)
columns = {row[1]: row for row in db.execute("PRAGMA table_info(users)")}
if not columns:
    print("users table does not exist yet - nothing to migrate.")
    sys.exit(0)

if columns["password_hash"][3] == 0:
    print("password_hash is already nullable - nothing to do.")
    sys.exit(0)

backup = DB_PATH.with_name(f"agrisense.db.bak-{time.strftime('%Y%m%d%H%M%S')}")
shutil.copy2(DB_PATH, backup)
print(f"backup written: {backup.name}")

ddl = db.execute(
    "select sql from sqlite_master where type='table' and name='users'"
).fetchone()[0]
if "password_hash VARCHAR(255) NOT NULL" not in ddl:
    print("unexpected users DDL, aborting:\n" + ddl)
    sys.exit(1)

indexes = [
    row[0]
    for row in db.execute(
        "select sql from sqlite_master where type='index' and tbl_name='users' and sql is not null"
    )
]

new_ddl = ddl.replace("CREATE TABLE users", "CREATE TABLE users_migrated").replace(
    "password_hash VARCHAR(255) NOT NULL", "password_hash VARCHAR(255)"
)
# Index DDL already targets "users"; it is replayed after the rename back to users.
new_indexes = indexes

row_count = db.execute("select count(*) from users").fetchone()[0]

db.execute("PRAGMA foreign_keys=OFF")
db.execute("BEGIN")
try:
    db.execute(new_ddl)
    db.execute("INSERT INTO users_migrated SELECT * FROM users")
    db.execute("DROP TABLE users")
    db.execute("ALTER TABLE users_migrated RENAME TO users")
    for sql in new_indexes:
        db.execute(sql)
    db.execute("COMMIT")
except Exception:
    db.execute("ROLLBACK")
    raise
finally:
    db.execute("PRAGMA foreign_keys=ON")

after = {row[1]: row for row in db.execute("PRAGMA table_info(users)")}
print(f"rows before={row_count} after={db.execute('select count(*) from users').fetchone()[0]}")
print("password_hash notnull flag:", after["password_hash"][3], "(0 = nullable)")
print("indexes restored:", len(new_indexes))
