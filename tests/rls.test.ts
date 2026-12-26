import { test } from "node:test"
import assert from "node:assert/strict"
import { PGlite } from "@electric-sql/pglite"
import { readFile } from "node:fs/promises"
import { POST } from "../app/api/sync/route"
import { GET as COACH_GET, POST as COACH_POST } from "../app/api/coach/route"
import { GET as AUTH_ME_GET } from "../app/api/auth/me/route"

test("sync, coach, and auth/me routes refuse anonymous requests", async () => {
  assert.equal((await POST(new Request("http://localhost/api/sync", { method: "POST" }))).status, 401)
  assert.equal((await COACH_GET(new Request("http://localhost/api/coach", { method: "GET" }))).status, 401)
  assert.equal((await COACH_POST(new Request("http://localhost/api/coach", { method: "POST" }))).status, 401)
  assert.equal((await AUTH_ME_GET(new Request("http://localhost/api/auth/me", { method: "GET" }))).status, 401)
})

test("migrations 001..009 enforce RLS, service_role auth grants, username uniqueness, privacy scrubbing, AI cycles, measurement revisions, and delete_my_data", async () => {
  const db = new PGlite()
  const a = "00000000-0000-4000-8000-000000000001"
  const b = "00000000-0000-4000-8000-000000000002"
  const c = "00000000-0000-4000-8000-000000000003"
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${a}'),('${b}'),('${c}');
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
      grant usage on schema auth to authenticated;
    `)
    for (const file of [
      "001_ironix.sql",
      "002_club_connections.sql",
      "003_meals.sql",
      "004_club_privacy.sql",
      "005_core_backend.sql",
      "006_social_privacy_and_account.sql",
      "007_ai_coach_cycles.sql",
      "008_username_auth.sql",
      "009_service_role_auth_grants.sql",
    ]) {
      await db.exec(await readFile(`supabase/migrations/${file}`, "utf-8"))
    }

    // 1. Anon must be denied on every exposed table & RPC
    await db.exec("set role anon")
    for (const tbl of [
      "athlete_records",
      "club_connections",
      "club_profiles",
      "club_invites",
      "club_blocks",
      "user_profiles",
      "user_stations",
      "workout_templates",
      "body_measurements",
      "measurement_revisions",
      "calibrations",
      "calibration_entries",
      "training_plans",
      "plan_weeks",
      "plan_days",
      "plan_exercises",
      "workouts",
      "workout_exercises",
      "workout_sets",
      "progression_approvals",
      "meals",
      "user_exercise_stats",
      "training_cycles",
      "cycle_reports",
      "ai_usage_ledger",
      "user_identities",
      "auth_rate_limits",
    ]) {
      await assert.rejects(db.query(`select * from public.${tbl}`), /permission denied/)
    }
    await assert.rejects(db.query("select public.redeem_club_invite('ABCD1234')"), /permission denied/)
    await assert.rejects(db.query("select public.delete_my_data()"), /permission denied/)

    // 2. User A populates normalized records
    await db.exec("set role authenticated")
    await db.exec(`set request.jwt.claim.sub = '${a}'`)

    await db.exec(
      "insert into athlete_records(key,payload) values('workout:one','{}') on conflict(owner,key) do update set payload=excluded.payload",
    )
    await db.query(
      "insert into user_profiles(display_name, age, height_cm, current_weight_kg, avoid_muscles, variety_preference) values ('Алиса', 27, 168, 60.5, array['calf'], 'varied')",
    )
    await db.query(
      "insert into user_stations(id, exercise_id, label, load_mode, kg_step) values ('st-1', 'bench', 'Тренажёр №1', 'machine_stack', 2.5)",
    )
    await db.query(
      "insert into workout_templates(template_key, template_slot, title, items) values ('tpl-1', 'base', 'Верх', '[{\"id\":\"bench\",\"sets\":3,\"rest\":90}]'::jsonb)",
    )
    // Measurement revision auto-append check
    await db.query(
      "insert into body_measurements(measured_date, weight_kg) values ('2026-12-20', 60.5)",
    )
    await db.query(
      "update body_measurements set weight_kg = 60.5 where measured_date = '2026-12-20'",
    )
    await db.query(
      "update body_measurements set weight_kg = 60.0 where measured_date = '2026-12-20'",
    )
    assert.equal((await db.query("select * from measurement_revisions")).rows.length, 2)

    // Calibration + entry
    await db.query(
      `insert into calibrations(id, part, calibration_date, title, status, progress_pct, completed_sets, total_sets, excluded_muscles, started_at, workout_payload)
       values ('cal-a-1', 1, '2026-12-20', 'Калибровка', 'paused', 50, 1, 2, array['calf'], now(), '{}'::jsonb)`,
    )
    await db.query(
      `insert into calibration_entries(calibration_id, item_index, set_index, muscle_group, exercise_id, weight_kg, reps, done)
       values ('cal-a-1', 0, 0, 'chest', 'bench', 40, 10, true)`,
    )

    // Plan + week + day + exercise
    const pRes = await db.query(
      `insert into training_plans(version, status, start_date, end_date, goal_code, split_style, session_minutes, calculation_source, fingerprint)
       values (1, 'active', '2026-12-21', '2027-01-17', 0, 'full', 60, 'onboarding', 'fp-1') returning id`,
    )
    const planId = (pRes.rows[0] as { id: string }).id
    const wRes = await db.query(
      `insert into plan_weeks(plan_id, week_number, start_date, end_date)
       values ($1, 1, '2026-12-21', '2026-12-27') returning id`,
      [planId],
    )
    const weekId = (wRes.rows[0] as { id: string }).id
    const dRes = await db.query(
      `insert into plan_days(plan_id, week_id, scheduled_date, day_index, title, planned_minutes, target_sets, target_reps_low, target_reps_high, target_rest_sec, target_rir)
       values ($1, $2, '2026-12-21', 0, 'Всё тело', 60, 3, 8, 12, 90, 2) returning id`,
      [planId, weekId],
    )
    const dayId = (dRes.rows[0] as { id: string }).id
    await db.query(
      `insert into plan_exercises(plan_day_id, order_index, exercise_id, muscle_group, recommended_sets, recommended_reps_low, recommended_reps_high, recommended_kg, rest_seconds, target_rir)
       values ($1, 0, 'bench', 'chest', 3, 8, 12, 40, 90, 2)`,
      [dayId],
    )

    // Completed workout + exercise + set (prescribed != actual)
    await db.query(
      `insert into workouts(id, plan_day_id, title, workout_date, planned_date, status, started_at, ended_at, total_exercises, total_sets, working_sets, total_reps, total_volume_kg, raw_payload)
       values ('wk-a-1', $1, 'Всё тело', '2026-12-21', '2026-12-21', 'completed', now(), now(), 1, 1, 1, 10, 425, '{}'::jsonb)`,
      [dayId],
    )
    const weRes = await db.query(
      `insert into workout_exercises(workout_id, order_index, exercise_id, muscle_group, prescribed_target)
       values ('wk-a-1', 0, 'bench', 'chest', '{"sets":3,"low":8,"high":12,"rest":90,"rir":2}'::jsonb) returning id`,
    )
    const weId = (weRes.rows[0] as { id: string }).id
    await db.query(
      `insert into workout_sets(workout_exercise_id, workout_id, set_index, prescribed_kg, prescribed_reps, actual_kg, actual_reps, done, was_manually_adjusted)
       values ($1, 'wk-a-1', 0, 40, 8, 42.5, 10, true, true)`,
      [weId],
    )

    // View returns User A's real stats
    const statsA = await db.query("select * from user_exercise_stats")
    assert.equal(statsA.rows.length, 1)
    assert.equal(Number((statsA.rows[0] as { total_volume_kg: string }).total_volume_kg), 425)

    // AI cycle + report + usage ledger for User A
    const cRes = await db.query(
      `insert into training_cycles(cycle_number, status, start_date, end_date, plan_id, plan_version, source, model_used, coach_summary)
       values (1, 'active', '2026-12-21', '2027-01-17', $1, 1, 'deepseek', 'deepseek-flash', 'Цикл 1') returning id`,
      [planId],
    )
    const cycleId = (cRes.rows[0] as { id: string }).id
    await db.query(
      `insert into cycle_reports(cycle_id, report_date, factual_metrics, ai_analysis, source, model_used)
       values ($1, '2027-01-17', '{"adherencePct":90}'::jsonb, '{"summary":"Отлично"}'::jsonb, 'deepseek', 'deepseek-flash')`,
      [cycleId],
    )
    await db.query(
      `insert into ai_usage_ledger(action, idempotency_key, status, model, prompt_tokens, completion_tokens, estimated_cost_usd)
       values ('generate_initial_plan', 'idem-a-1', 'ok', 'deepseek-flash', 1200, 1400, 0.0011)`,
    )

    // Server role (service_role) seeds user_identities & manages auth_rate_limits cleanly
    await db.exec("set role service_role")
    await db.query(
      `insert into public.user_identities(user_id, username, username_normalized, auth_email)
       values ($1, 'Alice_Fit', 'alice_fit', 'u.0001@u.ironix.club')`,
      [a],
    )
    await assert.rejects(
      db.query(
        `insert into public.user_identities(user_id, username, username_normalized, auth_email)
         values ($1, 'ALICE_FIT', 'alice_fit', 'u.0002@u.ironix.club')`,
        [b],
      ),
      /duplicate key|unique/,
    )
    await db.query(
      `insert into public.auth_rate_limits(bucket_key, attempts) values ('login:ip:testbucket', 1)`,
    )
    assert.equal((await db.query("select * from public.auth_rate_limits")).rows.length, 1)
    await db.query("delete from public.auth_rate_limits where bucket_key = 'login:ip:testbucket'")
    await db.query(
      "update public.user_profiles set username = 'Alice_Fit', username_normalized = 'alice_fit' where user_id = $1",
      [a],
    )
    await db.exec("reset role")
    await db.exec("set role authenticated")
    await db.exec(`set request.jwt.claim.sub = '${a}'`)
    assert.equal((await db.query("select * from public.user_identities")).rows.length, 1)
    await assert.rejects(
      db.query("insert into public.user_identities(user_id, username, username_normalized, auth_email) values ($1, 'hack', 'hack', 'u.9@u.ironix.club')", [a]),
      /permission denied/,
    )
    await assert.rejects(db.query("select * from public.auth_rate_limits"), /permission denied/)

    // 3. User B cannot see or modify ANY of User A's rows
    await db.exec(`set request.jwt.claim.sub = '${b}'`)
    for (const tbl of [
      "athlete_records",
      "user_profiles",
      "user_stations",
      "workout_templates",
      "body_measurements",
      "measurement_revisions",
      "calibrations",
      "calibration_entries",
      "training_plans",
      "plan_weeks",
      "plan_days",
      "plan_exercises",
      "workouts",
      "workout_exercises",
      "workout_sets",
      "progression_approvals",
      "meals",
      "user_exercise_stats",
      "training_cycles",
      "cycle_reports",
      "ai_usage_ledger",
      "user_identities",
    ]) {
      assert.equal((await db.query(`select * from public.${tbl}`)).rows.length, 0, `${tbl} leaked to B`)
    }

    // Forged inserts with User A's UUID rejected by RLS
    await assert.rejects(
      db.query("insert into user_profiles(user_id, display_name) values ($1, 'Hacker')", [a]),
      /row-level security/,
    )
    await assert.rejects(
      db.query(
        "insert into workouts(id, user_id, title, workout_date, status, started_at, raw_payload) values ('wk-hack', $1, 'x', '2026-12-21', 'completed', now(), '{}'::jsonb)",
        [a],
      ),
      /row-level security/,
    )
    // User B cannot update A's profile or workout
    assert.equal((await db.query("update user_profiles set display_name='X' returning *")).rows.length, 0)
    assert.equal((await db.query("update workouts set title='X' returning *")).rows.length, 0)
    // User B cannot delete A's data via delete_my_data()
    await db.query("insert into user_profiles(display_name) values ('Боб')")
    await db.query("select public.delete_my_data()")
    assert.equal((await db.query("select * from user_profiles")).rows.length, 0)

    // User A's data must remain completely intact!
    await db.exec(`set request.jwt.claim.sub = '${a}'`)
    assert.equal((await db.query("select * from user_profiles")).rows.length, 1)
    assert.equal((await db.query("select * from workouts")).rows.length, 1)

    // 4. Club granular privacy scrubbing (DB trigger zeroes out non-opted-in fields!)
    await db.query(
      `insert into club_profiles(visible, show_name, show_streak, show_flame, show_attendance, display_name, streak, compliant_days, workouts_30d)
       values (false, false, false, false, false, 'СекретноеИмя', 15, array['2026-12-20'::date], 12)`,
    )
    const scrubbed = (await db.query("select * from club_profiles where owner = $1", [a])).rows[0] as {
      visible: boolean
      display_name: string
      streak: number
      compliant_days: string[]
      workouts_30d: number
    }
    assert.equal(scrubbed.visible, false)
    assert.equal(scrubbed.display_name, "")
    assert.equal(scrubbed.streak, 0)
    assert.deepEqual(scrubbed.compliant_days, [])
    assert.equal(scrubbed.workouts_30d, 0)

    // Opt-in ONLY to name + attendance; streak & flame remain scrubbed
    await db.query(
      `update club_profiles set show_name=true, show_attendance=true, display_name='Алиса', streak=9, compliant_days=array['2026-12-21'::date], workouts_30d=7 where owner=$1`,
      [a],
    )
    await db.query(
      "insert into club_invites(code, expires_at) values ('INVITE01', now() + interval '1 day')",
    )
    await assert.rejects(db.query("select redeem_club_invite('INVITE01')"), /club_invite_self/)

    await db.exec(`set request.jwt.claim.sub = '${b}'`)
    const redeemed = await db.query("select redeem_club_invite('invite01') as creator")
    assert.equal((redeemed.rows[0] as { creator: string }).creator, a)
    assert.equal((await db.query("update club_connections set accepted=true returning *")).rows.length, 1)

    const friendProfile = (
      await db.query(
        "select display_name, streak, compliant_days, workouts_30d from club_profiles where owner=$1",
        [a],
      )
    ).rows[0] as { display_name: string; streak: number; compliant_days: string[]; workouts_30d: number }
    assert.equal(friendProfile.display_name, "Алиса")
    assert.equal(friendProfile.workouts_30d, 7)
    assert.equal(friendProfile.streak, 0)
    assert.deepEqual(friendProfile.compliant_days, [])

    // Blocking terminates connection and hides profile immediately
    await db.query("insert into club_blocks(blocked) values ($1)", [a])
    assert.equal((await db.query("select * from club_connections")).rows.length, 0)
    assert.equal((await db.query("select * from club_profiles where owner=$1", [a])).rows.length, 0)

    // Outsider C sees nothing
    await db.exec(`set request.jwt.claim.sub = '${c}'`)
    assert.equal((await db.query("select * from club_profiles")).rows.length, 0)
    assert.equal((await db.query("select * from club_invites")).rows.length, 0)
    assert.equal((await db.query("select * from workouts")).rows.length, 0)
  } finally {
    await db.close()
  }
})
