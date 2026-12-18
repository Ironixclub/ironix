import { test } from "node:test"
import assert from "node:assert/strict"
import { PGlite } from "@electric-sql/pglite"
import { readFile } from "node:fs/promises"
import { POST } from "../app/api/sync/route"
test("sync route refuses anonymous requests", async () => {
  assert.equal((await POST(new Request("http://localhost/api/sync", { method: "POST" }))).status, 401)
})
test("migration, retry and separation between two athletes", async () => {
  const db = new PGlite()
  const a = "00000000-0000-4000-8000-000000000001",
    b = "00000000-0000-4000-8000-000000000002"
  try {
    await db.exec(`
 create role authenticated;
 create role anon;
 create schema auth;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
 grant usage on schema auth to authenticated;
 `)
    await db.exec(await readFile("supabase/migrations/001_ironix.sql", "utf-8"))
    const c = "00000000-0000-4000-8000-000000000003"
    await db.query("insert into auth.users values ($1)", [c])
    await db.exec(await readFile("supabase/migrations/002_club_connections.sql", "utf-8"))
    await db.exec(await readFile("supabase/migrations/003_meals.sql", "utf-8"))
    await db.exec("set role anon")
    await assert.rejects(db.query("select * from club_connections"), /permission denied/)
    await assert.rejects(db.query("select * from athlete_records"), /permission denied/)
    await db.exec("set role authenticated")
    await db.exec("set request.jwt.claim.sub = '" + a + "'")
    const write =
      "insert into athlete_records(key,payload) values('workout:one','{}') on conflict(owner,key) do update set payload=excluded.payload"
    await db.exec(write)
    await db.exec(write)
    assert.equal((await db.query("select * from athlete_records")).rows.length, 1)
    await db.exec("set request.jwt.claim.sub = '" + b + "'")
    assert.equal((await db.query("select * from athlete_records")).rows.length, 0)
    await assert.rejects(
      db.query("insert into athlete_records(owner,key,payload) values ($1,'settings','{}')", [a]),
      /row-level security/,
    )
    assert.equal((await db.query("update athlete_records set payload='{}' returning *")).rows.length, 0)
    await db.exec(write)
    assert.equal((await db.query("select * from athlete_records")).rows.length, 1)
    await db.exec("insert into athlete_records(key,payload) values ('meal:one','{}')")
    await db.query("insert into club_connections(recipient) values ($1)", [a])
    const accept = "update club_connections set accepted=true returning *"
    assert.equal((await db.query(accept)).rows.length, 0)
    await assert.rejects(db.query("update club_connections set recipient=$1", [c]), /permission denied/)
    await db.exec("set request.jwt.claim.sub = '" + c + "'")
    assert.equal((await db.query("select * from club_connections")).rows.length, 0)
    assert.equal((await db.query("delete from club_connections returning *")).rows.length, 0)
    await db.exec("set request.jwt.claim.sub = '" + a + "'")
    assert.equal((await db.query("select * from athlete_records where key='meal:one'")).rows.length, 0)
    await db.exec("insert into athlete_records(key,payload) values ('meal:one','{}')")
    await assert.rejects(
      db.query("insert into athlete_records(owner,key,payload) values ($1,'meal:two','{}')", [b]),
      /row-level security/,
    )
    assert.equal((await db.query("select * from athlete_records where key='meal:one'")).rows.length, 1)
    assert.equal((await db.query(accept)).rows.length, 1)
    assert.equal((await db.query("select * from athlete_records where owner=$1", [b])).rows.length, 0)
    assert.equal((await db.query("delete from club_connections returning *")).rows.length, 1)
  } finally {
    await db.close()
  }
})
