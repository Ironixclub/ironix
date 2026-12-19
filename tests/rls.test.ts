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
    await db.exec(await readFile("supabase/migrations/004_club_privacy.sql", "utf-8"))
    await db.exec("set role anon")
    await assert.rejects(db.query("select * from club_connections"), /permission denied/)
    await assert.rejects(db.query("select * from club_profiles"), /permission denied/)
    await assert.rejects(db.query("select * from club_invites"), /permission denied/)
    await assert.rejects(db.query("select * from club_blocks"), /permission denied/)
    await assert.rejects(db.query("select redeem_club_invite('ABCD1234')"), /permission denied/)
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

    // Test 004_club_privacy: closed invites, opt-in visibility, zero diary access, blocking
    await db.exec("set request.jwt.claim.sub = '" + a + "'")
    await db.query(
      "insert into club_profiles(visible, display_name, streak) values (false, 'Алиса', 5)",
    )
    await db.query(
      "insert into club_invites(code, expires_at) values ('INVITE01', now() + interval '1 day')",
    )
    // Self-redemption rejected
    await assert.rejects(db.query("select redeem_club_invite('INVITE01')"), /club_invite_self/)

    // Outsider C cannot read A's invites or private profile
    await db.exec("set request.jwt.claim.sub = '" + c + "'")
    assert.equal((await db.query("select * from club_invites")).rows.length, 0)
    assert.equal((await db.query("select * from club_profiles where owner=$1", [a])).rows.length, 0)

    // B redeems closed invite without knowing A's UUID
    await db.exec("set request.jwt.claim.sub = '" + b + "'")
    const redeemed = await db.query("select redeem_club_invite('invite01') as creator")
    assert.equal((redeemed.rows[0] as { creator: string }).creator, a)
    // Reuse rejected
    await assert.rejects(db.query("select redeem_club_invite('INVITE01')"), /club_invite_used/)
    // B accepts connection
    assert.equal((await db.query(accept)).rows.length, 1)
    // A's visible=false profile stays hidden
    assert.equal((await db.query("select * from club_profiles where owner=$1", [a])).rows.length, 0)
    // A opts in: B sees only summary, NEVER athlete_records
    await db.exec("set request.jwt.claim.sub = '" + a + "'")
    await db.query("update club_profiles set visible=true where owner=$1", [a])
    await db.exec("set request.jwt.claim.sub = '" + b + "'")
    const friendProfile = await db.query(
      "select display_name, streak from club_profiles where owner=$1",
      [a],
    )
    assert.deepEqual(friendProfile.rows, [{ display_name: "Алиса", streak: 5 }])
    assert.equal((await db.query("select * from athlete_records where owner=$1", [a])).rows.length, 0)

    // Blocking removes connection and hides profile; subsequent invite redemption fails
    await db.query("insert into club_blocks(blocked) values ($1)", [a])
    assert.equal((await db.query("select * from club_connections")).rows.length, 0)
    assert.equal((await db.query("select * from club_profiles where owner=$1", [a])).rows.length, 0)
    await db.exec("set request.jwt.claim.sub = '" + a + "'")
    await db.query(
      "insert into club_invites(code, expires_at) values ('INVITE02', now() + interval '1 day')",
    )
    await db.exec("set request.jwt.claim.sub = '" + b + "'")
    await assert.rejects(db.query("select redeem_club_invite('INVITE02')"), /club_blocked/)
  } finally {
    await db.close()
  }
})
