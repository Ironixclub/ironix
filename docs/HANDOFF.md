# IRONIX 2.0 · Titanium Glass

## Исправление P0 `lookup_failed` (`502`) при регистрации/входе (26 декабря 2026)

- **Точная причина после подключения переменных в Vercel (`7P6CTdBm8QFFTaeEtPj2d24fpkPp`):**
  - В `edge_logs` и `postgres_logs` проекта `fecygcxywdflnvwmlcbs` запросы серверного клиента (`SUPABASE_SECRET_KEY`) падали с **`HTTP 403` / Postgres `42501 permission denied for table auth_rate_limits` и `permission denied for table user_identities`**, что возвращало клиенту **`HTTP 502` `lookup_failed`** («Не удалось проверить доступность никнейма. Попробуйте позже.»).
  - У роли `service_role` в `fecygcxywdflnvwmlcbs` (`rolbypassrls = true`, `rolsuper = false`) были только права `REFERENCES, TRIGGER, TRUNCATE` (`Dxtm/postgres`) без `SELECT, INSERT, UPDATE, DELETE` на `user_identities`, `auth_rate_limits` и `user_profiles`.
- **Миграция `009_service_role_auth_grants.sql` (применена в живой базе `fecygcxywdflnvwmlcbs`):**
  - Выданы минимальные DML-права **только** для `service_role`: `SELECT, INSERT, UPDATE, DELETE` на `public.user_identities` и `public.auth_rate_limits`, `SELECT, INSERT, UPDATE` на `public.user_profiles`.
  - Права `anon` (`0` прав) и `authenticated` (owner-only RLS, `SELECT` только своей строки в `user_identities`, `0` прав на `auth_rate_limits`) не менялись. Новых security-замечаний в `get_advisors` нет.
- **Код и тесты:** в `lib/auth-server.ts` добавлено безопасное логирование кодов ошибок без PII/секретов (`[ironix-auth] ... { code }`). В `tests/rls.test.ts` добавлена проверка `009_service_role_auth_grants.sql` под ролью `service_role`.

## Исправление P0 авторизации по никнейму и паролю (26 декабря 2026)

- **Причины инцидента на `www.ironix.club`:**
  1. На production-проекте Vercel (`www.ironix.club`) отсутствовали переменные окружения Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`): клиентские чанки не содержали `fecygcxywdflnvwmlcbs`, `/api/sync` и `/api/auth/me` отвечали `503`, `/api/auth/login` — `503 auth_server_unconfigured`.
  2. В `components/Account.tsx` при `cloud === null` форма регистрации/входа тихо вызывала локальный `onLocalAuth` без запросов к `/api/auth/register` и `/api/auth/login`. Любой занятый никнейм выглядел свободным, любой неверный пароль «пускал внутрь» в локальный `guest`-режим (`localStorage["ironix-v1:guest"]`), а после очистки Safari данные исчезали.
- **Проверка живой базы `fecygcxywdflnvwmlcbs` и аккаунта `cernavation`:**
  - Миграции `001`–`008` применены, на всех 26 таблицах `public` включён RLS (у `anon` 0 прав; `curl` к REST API подтверждает `HTTP 401 / 42501` по `user_identities`, `user_profiles`, `calibrations`, `calibration_entries`, `workouts`, `workout_sets`, `training_plans`, `athlete_records`, `auth_rate_limits`).
  - В `auth.users` обнаружены только 3 синтетических тестовых аккаунта от 24 декабря (`test-athlete-a@ironix.club`, `test-athlete-b@ironix.club`, `test-delete-c@ironix.club`); в `public.user_identities` — 0 записей. Профиль `cernavation` / `Алексей` и его первая часть калибровки в Supabase не записывались из-за работы production без облачных переменных. Фиктивные аккаунты и результаты не создавались; на Mac в локальном Chrome/Downloads/PWA также нет данных `ironix.club` для `cernavation` (найдена только пустая локальная dev-запись `127.0.0.1:3000` от 19 декабря).
- **Исправления в коде:**
  - **Полное удаление тихого локального входа:** при `!cloud` на любом не-localhost домене (`www.ironix.club`, Preview) отображается честный экран «Облачная авторизация недоступна» без полей ввода и без входа в `guest`. На `localhost` / `127.0.0.1` без `.env.local` отображается явный экран «Локальный режим» с кнопкой «Попробовать без аккаунта».
  - **Строго 2 поля (`Никнейм` + `Пароль`) без email:** убрано поле подтверждения пароля на регистрации, добавлен переключатель видимости пароля, сохранены атрибуты менеджеров паролей Safari/iOS (`autocomplete="username"`, `new-password`, `current-password`, `autoCapitalize="none"`, `autoCorrect="off"`). Из `ProfilePage` полностью удалён блок привязки/восстановления email.
  - **Укрепление серверной авторизации и гидратации:** в `lib/auth-server.ts` добавлены единые сообщения `401` («Неверный никнейм или пароль.»), проверка и откат (`deleteUser`) при конфликте уникальности `user_profiles`, защита от отсутствующего ключа (`503`), резервная гидратация завершённых `calibrations` в `lib/server-supabase.ts`, отказ от перезаписи `timezone`/`user_profiles` при read-only синхронизации в `lib/storage.ts`, гарантированная очистка `localStorage` (`clearDeviceCache`) прямо в обработчике `SIGNED_OUT` до переключения на экран входа, честные статусы синхронизации (`effectiveSyncState`) и запрет повторного показа онбординга после загрузки серверного профиля.
  - **Поддержка альтернативных имён ключей Supabase** (`NEXT_PUBLIC_SUPABASE_ANON_KEY` как запасной к `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` как запасной к `SUPABASE_SECRET_KEY`).
- **Что необходимо сделать вручную в Vercel (`www.ironix.club`):**
  - В текущей сессии Vercel CLI (`cernaloid-4490s-projects`) проект `ironix` (`www.ironix.club`) отсутствует. Добавьте в настройках Production Environment Variables проекта `www.ironix.club` и выполните **новую сборку (Redeploy)**:
    - `NEXT_PUBLIC_SUPABASE_URL` (`https://fecygcxywdflnvwmlcbs.supabase.co`)
    - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
    - `SUPABASE_SECRET_KEY` (строго без `NEXT_PUBLIC_`)
  - После этого в локальный `.env.local` добавьте `SUPABASE_SECRET_KEY` для живого прогона `tests/username-auth-live-e2e.mjs`.
- **Проверки:** `npm run check`, `npm run lint`, `npm test` (91/91 включая PGlite RLS `001`–`008` и конкурентную гонку регистрации), живой `anon` RLS-аудит (`HTTP 401` на 9 таблицах), `tests/motions.mjs` (21/21), `tests/cloud.mjs` (Chromium mobile + desktop: 2 поля без email, `409`, `401`, `503`, честная ошибка/повтор синхронизации, очистка кэша при выходе, восстановление профиля и Калибровки Часть 2 в чистом контексте, изоляция A/B и `403`). WebKit-бинарник Playwright на этом Mac не установлен (`npx playwright install`). Штатный `npm run test:ui` по-прежнему останавливается на старом несоответствии в `tests/setup-regression.mjs:24` (ожидание «Настроить план» сразу после входа без прохождения `<Tour>`).

## Анимации r002 в main (26 декабря 2026)

- Ветка `feat/r002-motions-review` влита fast-forward в `main` и опубликована в `origin/main` после явного подтверждения владельцем всех трёх пунктов выпуска: лицензии Silver Sentinel (Meshy), прав перераспространения на гантели `D@v001` (`01-Hammer.blend`) и приёмки к публикации (снятие `ALEXEY_INTERNAL_ONLY` / `publication: HOLD`).
- В `public/motion/` интегрированы 17 роликов `r002` (H.264 `yuv420p`, `720×720`, 24 fps, без звука) с постерами WebP (`720×720`, `quality: 87`): заменены `curl`, `lateral`, `dbbench`; добавлены `wrist`, `incline-dumbbell-press`, `press`, `chest-supported-dumbbell-row`, `push`, `close`, `crunch`, `abduction`, `air`, `goblet`, `lunge` (8 с / 192 кадра), `ext`, `seated-leg-curl`, `hip-abduction-machine`. Прежние 4 ролика (`bench`, `legs`, `pulldown`, `row`) сохранены; всего в `lib/media.ts` 21 упражнение с видео.
- Не включены: `hip-adduction-machine` (`catalog: false`, отсутствует в каталоге из 69 упражнений), эталоны `AN01` (`hammer`, `pulldown`) и партии `HOLD` (`AN14`–`AN16`). Исходный комплект `r002` и файлы `.blend` в репозиторий не входят. Кэш `public/sw.js` не менялся — видео загружаются по запросу.
- Подробные уведомления об источниках (`Meshy`, `MHR Apache-2.0`, `vinish.dev CC BY 4.0`, гантели `D`) сохранены в [ART.md](ART.md).
- Проверки: `npm run check`, `npm run lint`, `npm test` (90/90), `npm run build` и `node tests/motions.mjs` (21/21 видео + постеры HTTP 200 + `720×720`/`800×640` + `0,5×` + fallback при ошибке сети + 320/390/1280 px без переполнения) — пройдено. Штатный `npm run test:ui` остановился на прежнем несоответствии в `tests/setup-regression.mjs:23` (ожидание удалённой кнопки «Попробовать без аккаунта», как указано ниже в разделе от 25 декабря).

## Внутренняя проверка 3D · 25 декабря 2026

Основа main 3ad6ee3. Комплект на Mac в /Users/user/Desktop/IRONIX-Media. Исходный MANIFEST.json описывает 16 моделей, MANIFEST-additions.json добавляет 5. В Media-Lab актуальны registry.json, sources.json, CREDITS.md, PROJECT_STATUS.md. Их предыдущие версии в original-v001/Media-Lab. Путь к мастеру задаёт поле master относительно Media-Lab. Рядом с каждым master.blend сохранены rig.json, meta.json, qa.json и PROMPT.txt. Устаревшие абсолютные пути Иосифа в документах оставлены для истории. Персонаж в Character/Titanium. IRONIX-Motion-Plan сохранён без изменений. Релиза IRONIX-Motion-Work с утверждённым AN01 пока нет.

- lib/equipment.ts связывает 48 действующих exercise ID с 20 мастерами. Все связи из jobs.json сверены, дополнительно учтены rdl, dbrow, face, barcurl, kick, dbcalf, floor и cable-pull-through. Для тросовых движений показана станция X без гарантии наличия нужной рукояти. Четыре отложенных ID перечислены в pendingExercises. G доступен только в общем просмотре. K не подставляется для сгибания лёжа. Индексы gear, профиль и журнал сохранены.
- Для повторного статического экспорта задайте ROOT=/Users/user/Desktop/IRONIX-Media, используйте команду из scripts/export-equipment.py с этим корнем, затем `python3 scripts/pack-equipment.py "$ROOT"`. На Mac проверен Blender 5.3.1 с отключённым autoexec и use_scripts=False, без сохранения сцен. Для карточек и движения по стандарту нужен 4.5.9 LTS. В web лежат GLB, в packed только gzip-копии с расширением .bin. Для Sentinel сохранены базовые позиции, нормали, UV, индексы и исходная текстура, исключены тестовая анимация, морфы с нулевыми весами и служебные атрибуты. Мастера и риг не затрагиваются.
- next.config.ts проверяет наличие public/equipment-review при сборке и останавливает сборку Vercel production при наличии каталога. Защита доступа самого Preview обязательна отдельно. ModelReview загружает modelScene, Three.js и один файл после нажатия. Рисование только при открытии, повороте и изменении размера. При закрытии освобождаются ресурсы WebGL. SW не добавляет модели в Cache Storage. Проверка в tests/equipment.mjs требует локального режима. Штатные тесты первого запуска ожидают прежнюю гостевую кнопку, а flow и sets используют прежнее меню старта.
- До внешнего выпуска нужны подтверждения источников, включая D и Meshy, сохранение атрибуции vinish.dev CC BY 4.0 и описаний изменений из CREDITS.md, проверка посадки и механики. В registry визуальная приёмка ожидается для D B F R L M V Z, у U-ROW принят макет до изменения отделки. Технический статус PASS у D F R, остальные PARTIAL. Снимок Motion Plan старше дополнения. Изменение статуса Q C M V Z в реестре не снимает ограничений на задания без релиза Иосифа.

[Продуктовые решения](PRODUCT-DECISIONS.md) · [Модели и приватность](MODELS.md) · [Иллюстрации](ART.md)

## Регистрация и вход по `username + пароль` (24 декабря 2026)

- **Миграция `008_username_auth.sql` применена в живой базе `fecygcxywdflnvwmlcbs`:**
  - `public.user_identities`: однозначная связь `user_id` (`auth.users.id`) ↔ `username` + `username_normalized` (`UNIQUE`, регистронезависимая уникальность на уровне БД) + `auth_email` (`u.<uuid>@u.ironix.club` либо подтверждённый email позже) + `has_verified_email` / `recovery_email`. RLS: `anon` — 0 прав, `authenticated` — только `SELECT` своей строки.
  - `public.user_profiles`: добавлены `username`, `username_normalized` с уникальным частичным индексом `user_profiles_username_normalized_uniq`.
  - `public.auth_rate_limits`: серверная таблица с SHA-256 хэшами ключей защиты от перебора (RLS включён, 0 клиентских прав, доступ только у серверного ключа).
- **Серверный адаптер и API (`Cache-Control: private, no-store`, без логирования паролей/токенов):**
  - `lib/username.ts`: единые правила валидации `username` (`3–24` символа, `a-z0-9._-`, без двойных точек и зарезервированных имён) и пароля (`≥8` символов + подтверждение).
  - `lib/auth-server.ts`, `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`: серверный `auth.admin.createUser({ email: u.<uuid>@u.ironix.club, password, email_confirm: true })` (без отправки писем и без глобального отключения подтверждения email), откат `deleteUser` при гонке уникальности, реальный вход через `signInWithPassword` на публичном клиенте, единый ответ `401` на неверный логин/пароль, запрет прямого входа по техническому `@u.ironix.club`, гибридный rate-limit (`429` + `Retry-After`), обратная совместимость входа для старых email-аккаунтов.
- **Клиент (`components/Account.tsx`, `components/App.tsx`):**
  - Экран `Auth`: `Username` + `Пароль` + `Подтвердите пароль` (регистрация) / `Username` + `Пароль` (вход), явное предупреждение, что без подтверждённого email восстановление забытого пароля недоступно.
  - Профиль: отображение `@username`, блок «Восстановление пароля» с возможностью добавить и подтвердить email позже (`cloud.auth.updateUser({ email })`).
  - `logout()`: сбрасывает отложенную синхронизацию, вызывает `signOut({ scope: "local" })`, очищает кэш устройства (`clearDeviceCache`) и мгновенно скрывает данные предыдущего аккаунта.
- **Статус живой проверки:**
  - `npm run check`, `npm run lint`, `npm test` (89/89, включая `tests/auth-username.test.ts` и PGlite RLS `001`–`008`), `npm run build` и визуальное превью формы пройдены.
  - **Ожидает серверный ключ для живого E2E:** в локальном `.env.local` пока отсутствует `SUPABASE_SECRET_KEY`, а в текущей команде Vercel CLI (`cernaloid-4490s-projects`) отсутствует проект `ironix` (`www.ironix.club`). После добавления `SUPABASE_SECRET_KEY` локально и в Vercel запускается `tests/username-auth-live-e2e.mjs` (2 новых тестовых аккаунта, полный цикл и автоудаление только тестовых аккаунтов).

---

## Персональный AI-тренер на DeepSeek и месячные циклы (24 декабря 2026)

- **Миграция `007_ai_coach_cycles.sql` применена в живой базе `fecygcxywdflnvwmlcbs`:**
  - `user_profiles`: добавлены `ai_consent_granted`, `ai_consent_at`, `barbell_kg` (по умолчанию `20`), `plate_inventory` (`[25, 20, 15, 10, 5, 2.5, 1.25]`).
  - Новые таблицы с owner-only RLS (`anon` запрещён, `authenticated` только свои строки): `public.training_cycles` (исходный сохранённый план цикла, реалистичные цели, источник `deepseek`/`algorithm`, токены и стоимость), `public.cycle_reports` (фактические метрики + анализ цикла), `public.ai_usage_ledger` (аудит, учёт расходов, лимиты и идемпотентный кэш ответов за `$0`).
  - `GET /api/account/export` и `DELETE /api/account` обновлены с учётом всех трёх таблиц.
- **Новые доменные и серверные модули:**
  - `lib/plates.ts`: чистая математика расчёта блинов на штангу на каждую сторону (точное разложение минимальным числом дисков через DP, учёт веса грифа 20/15/10 кг, предупреждение при весе меньше грифа и варианты округления для невозможных комбинаций). Встроен в `components/SetPanel.tsx` для всех штанговых упражнений (`equipment.includes(1)`).
  - `lib/program.ts`: индивидуальный сплит по дням недели (`customSplit` в шаге 6 `Setup.tsx`), двухэтапная калибровка **Часть 1 (Верх тела)** и **Часть 2 (Низ и корпус)** с 2–3 вариантами упражнений на слот (`calibrationSlots`), реалистичной длительностью с учётом разминки и отдыха (`estimateWorkoutMinutes`), щадящими рекомендациями для новичков и пользователей `<18`, и блокировкой генерации цикла до завершения нужных частей калибровки (`calibrationStatus`).
  - `lib/cycle.ts`: реалистичные цели месяца как ориентир (`buildRealisticMonthlyGoals`), фактический отчёт в коде без смешивания несопоставимых станций/упражнений (`computeCycleFactualMetrics`), строго обезличенный payload (`buildAnonymizedCoachPayload` без PII), валидатор/ограничитель ответов AI (`validateAndSanitizeAiPlan`, `validateAndSanitizeAiAnalysis`) и безопасный алгоритмический фолбэк (`buildAlgorithmicCyclePlan`, `buildAlgorithmicCycleAnalysis`).
  - `lib/deepseek.ts` + `app/api/coach/route.ts`: серверный клиент DeepSeek (`deepseek-flash` по умолчанию, смена через `DEEPSEEK_MODEL`, расчёт стоимости по тарифам 2026 peak/off-peak, таймаут, лимиты бюджета/частоты, идемпотентность, fallback без выдачи невалидного плана).
  - Исправлен поиск и фильтры каталога в `components/Shared.tsx` (нормализация дефисов/ё/пробелов, поиск по вторичным мышцам и инвентарю, подсказка при скрытии фильтром «Под мой профиль») и убран лимит 24 упражнений в поиске предпочтительных движений в `Setup.tsx`.
- **Для живого теста DeepSeek и деплоя требуется от владельца:**
  - Добавить серверный `DEEPSEEK_API_KEY` локально в `/Users/user/Desktop/ironix/.env.local` (файл в `.gitignore`) для живого замера реальных токенов и стоимости цикла, а при подготовке production — в Vercel Environment Variables (без `NEXT_PUBLIC_`).

---

## Полноценный бэкенд на Supabase (24 декабря 2026)

- **Проект Supabase:** `Ironixclub's Project` (ref `fecygcxywdflnvwmlcbs`, регион `eu-west-2`, статус `ACTIVE_HEALTHY`, Postgres `17.12`). Публичный URL — `https://fecygcxywdflnvwmlcbs.supabase.co`. Секретные ключи не используются в клиентском коде и не попадают в Git; локальный `.env.local` игнорируется `.gitignore`.
- **Миграции применены в живой базе (`001`–`006`):** `001_ironix`, `002_club_connections`, `003_meals`, `004_club_privacy`, `005_core_backend` (`part1` + `part2`), `006_social_privacy_and_account`. Создана 21 таблица в `public` (везде включён RLS, `anon` лишён всех прав, минимальные `GRANT` для `authenticated`) + view `public.user_exercise_stats` (`security_invoker = true`) + функция `public.delete_my_data()` (`security invoker`, `set search_path = ''`).
- **Схема и сохранение данных:**
  - Профиль, предпочтения (разнообразие, выбранные упражнения, часовой пояс, единицы, виджеты, черновик онбординга, `tour_seen`): `user_profiles`, `user_stations`, `workout_templates`.
  - История замеров: `body_measurements` + append-only `measurement_revisions` (автозапись триггером `log_measurement_revision`).
  - Обе части калибровки (с возможностью прервать и продолжить с другого устройства, строгим исключением `avoid`-групп на клиенте и сервере): `calibrations`, `calibration_entries`.
  - Версионированные планы на месяц: `training_plans` → `plan_weeks` → `plan_days` → `plan_exercises`.
  - Фактические тренировки отдельно от исходного назначения (`prescribed_*` ≠ `actual_*`, `was_manually_adjusted`): `workouts`, `workout_exercises`, `workout_sets`, `progression_approvals`, `meals`.
  - Обратная совместимость: `athlete_records` сохранена и дополнена policy `personal_delete`.
- **API-маршруты (`Cache-Control: private, no-store`, JWT + RLS без `service_role` для обычных операций):**
  - `POST /api/sync` (v2 структурированная синхронизация + совместимый legacy-путь).
  - `GET/POST /api/club` (гранулярные флаги видимости `showName`, `showStreak`, `showFlame`, `showAttendance`; все выключены по умолчанию; триггер `club_profiles_enforce_privacy` обнуляет невыбранные поля; `decline`/`remove`/`block`/`unblock`; метрики пересчитываются на сервере).
  - `GET /api/account/export` (выгрузка JSON только данных владельца).
  - `DELETE /api/account` (удаление данных через `delete_my_data()`; удаление строки в `auth.users` выполняется только если на сервере задан `SUPABASE_SECRET_KEY`).
- **Клиент и устойчивость:** `lib/storage.ts` отслеживает `dirtyRevision`, `draftDirty`, `draftCleared`, `setupDraftDirty`, `prefsDirty`, `planDirty`; выполняет повтор с backoff (502/503/504/429/сеть) и обновление сессии при `401`; `App.tsx` мгновенно сбрасывает изменения после завершения подхода, паузы, завершения занятия и сохранения анкеты/замеров, а также подтягивает отложенные правки сразу после завершения текущего запроса. Все экраны (`Active`, `Workouts`, `Progress`, `Report`, `Setup`, `Club`, `Account`) показывают честный статус сохранения и поддерживают восстановление на втором устройстве.
- **Проверено:**
  - `npm run check`, `npm run lint`, `npm test` (77/77, включая PGlite RLS `001`–`006`, `tests/stats.test.ts`, `tests/storage.test.ts`) и `npm run build`.
  - Живой E2E-сценарий `tests/supabase-live-e2e.mjs` на `http://127.0.0.1:3032` с живым Supabase `fecygcxywdflnvwmlcbs` и тремя синтетическими аккаунтами (`A`, `B`, `C`): регистрация/вход, онбординг с перезагрузкой, калибровка часть 1 (пауза, очистка `localStorage`, восстановление из БД, завершение, без исключённых мышц), калибровка часть 2, версионированные планы (`v1`→`v2`→`v3`), тренировка с ручной правкой веса и повторов (`40` → `47.5` кг, `10` → `11` повт., сохранение `prescribed_*` отдельно от `actual_*`), замеры с `measurement_revisions`, восстановление во втором чистом браузерном контексте, живые проверки PostgREST RLS (для `anon` и аккаунта `B` по всем 21 таблицам — 0 утечек и отказ на поддельные записи), дружба по коду приглашения и выборочная видимость с обнулением невыбранных полей, экспорт JSON (`GET /api/account/export`), удаление аккаунта `C` (`DELETE /api/account`).
- **Осталось настроить вручную (production-деплой не выполнялся):**
  1. **Vercel** (в текущей команде `cernaloid-4490s-projects` проект `ironix` отсутствует; на `www.ironix.club/api/sync` сейчас `503`): добавить `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, при необходимости `NEXT_PUBLIC_CLUB_ENABLED` (`1`/`0`) и серверный `SUPABASE_SECRET_KEY` (без `NEXT_PUBLIC_`) для удаления `auth.users`, затем выполнить новую сборку после вашего подтверждения.
  2. **Supabase Auth Dashboard:** настроить собственный SMTP (встроенный ограничивает 2 письма/час и отклоняет `.test`-адреса) и проверить Redirect URLs (`/account` для production, preview и localhost).
  3. **Советники Supabase (advisors):** критических ошибок 0; 1 security WARN на намеренно вызываемую `authenticated` функцию `public.redeem_club_invite(p_code text)` из `004`; 1 performance WARN на 2 SELECT-политики `public.club_profiles` из `004` (в обновлённом `006_social_privacy_and_account.sql` уже объединены для чистых баз).

---

Локальная разработка основана на main ee5eedb. Описание старых веток ниже приведено для истории. Автоматической публикации нет.

- Главная, тренировки, упражнения, питание и прогресс доступны из Navigation. Профиль и доступный клуб открываются через аватар. Состояние фильтров принадлежит сеансу владельца. Шаблоны, порядок виджетов и единицы объёма остаются на устройстве. Другой порт означает отдельное хранилище браузера.
- В lib/week.ts плановые даты сверяются с полем planned и рабочими подходами. Повторная калибровка и свободная активность не закрывают слот. Связка Summary → App → Progress передаёт выбранную календарную неделю. Исторические отчёты не меняют журнал. Для архивных дат без сохранённого задания точный план подходов не показываем.
- SetPanel показывает цель и факт отдельно. Правка, первый ввод и шаг снаряда доступны из одной панели. Прежние механизмы станции, паузы, разминки, отмены, подтверждений и блокировки при боли сохранены. Наставник использует общую карточку в каталоге и занятии.
- Необязательные поля profile.sex и profile.buildView проходят общую схему клиента и API. Старые данные не требуют заполнения этих полей. Процент жира находится только в Measurement.bodyFat. В незавершённой анкете временно сохраняется строка ввода. Обновление дневного замера объединяет заполненные поля. Нет миграций БД или изменений RLS.
- Восстановлены существующие записи питания и компоненты редактора. Повтор создаёт новый ID. Серверные маршруты по умолчанию отключены. Наличие прежнего ключа Gemini не включает модель. Питание и вопросы проверены на синтетических данных, тест провайдера использует подменённый транспорт.
- В кэше ironix-shell-10 остаётся публичная статика. Ролики загружаются отдельно по запросу. API и личные данные исключены. Изменения медиа проверяются через tests/night.mjs и tests/v2.mjs. Ещё один набор tests/meals.mjs проверяет дневник и ошибки фото. Для дополнительных запусков WebKit поддерживаются тесты fitness и v2 с WEBKIT=1.
- Необходима отдельная проверка на физических устройствах, в установленной PWA, с реальной серверной регистрацией, синхронизацией и моделью. Движения визуально проверены разработчиком, тренер не проводил экспертизу.

## Архив · локальная переработка от 19 декабря 2026

Рабочая копия продолжает коммит `870812c` в `rescue/black-titanium`. Описание Titanium ниже относится к предыдущему интерфейсу. Публикации не было.

- В `app/globals.css` находятся общие переменные и стили, в `app/fitness.css` — компоновка экранов, жесты, анимации и адаптивные размеры. Стекло применяется к плавающей навигации и управлению занятием. В `public/fitness` лежат манифест и 69 навигационных SVG, привязанных к ID каталога. Технические иллюстрации остались в гайде.
- `App.tsx` координирует сеанс, прокрутку вкладок, обратный отсчёт, лист профиля и редактор. `Navigation.tsx` содержит нижнюю панель и мини-плеер. Вкладка «Друзья» требует авторизации, флага клуба и успешного запроса к `/api/club`. В гостевой сборке доступны две вкладки.
- `Summary.tsx` отображает неделю, календарь, кольца и редактируемые плитки. `Workouts.tsx` формирует занятия из расписания и пользовательских шаблонов. Изменение на сегодня имеет приоритет над общим шаблоном. Свободные занятия не закрывают плановый день. Начатое занятие хранит собственный набор упражнений и целей.
- В `lib/storage.ts` добавлены локальные настройки компоновки, единиц объёма и шаблонов с проверкой схем и разделением по владельцу. Они зависят от источника, включая порт, и удаляются при очистке локальных данных. Серверная синхронизация журнала сохранена. Новые поля профиля и тренировки опциональны. Старые записи читаются без миграции БД.
- `Active.tsx` и `SetPanel.tsx` ведут сеанс с отдельными часами занятия и подхода. `lib/training.ts` исключает паузы из активного времени. В `lib/program.ts` добавлен выбор стартового дня сплита. Ограничения при боли и правила подтверждения прогрессии остаются в силе.
- Кэш PWA обновлён до `ironix-shell-9`. Сценарий `tests/fitness.mjs` входит в `npm run test:ui`. В WebKit его можно запустить с `WEBKIT=1`, при необходимости указав `WEBKIT_PATH` и `BASE_URL`. Тест клуба с имитацией сервера требует сборки с тестовыми переменными Supabase и `NEXT_PUBLIC_CLUB_ENABLED=1`, затем `TEST_CLUB=1 node tests/cloud.mjs` с нужным `BASE_URL`.
- Проверки выполнялись в отдельных профилях. Реальный Supabase, аппаратная блокировка iPhone, клавиатура iOS и поведение установленной PWA на телефоне требуют отдельной проверки.

---

## Архив Black Titanium от 19 декабря 2026

Ветка `rescue/black-titanium` продолжает локальный коммит `832a897` с исправлением черновика анкеты. Дальнейшее описание `beta/core` относится к предыдущей версии. Светлая тема больше не применяется.

- В `app/globals.css` собраны тёмные токены, полупрозрачные поверхности, подвижный индикатор вкладок и адаптация к системным ограничениям анимации. На главном экране используются оригинальный SVG и графика `Plate.tsx`. Общая ширина оболочки и стабильный отступ под полосу прокрутки удерживают аватар на месте.
- В `SetPanel.tsx` доступен прямой ввод веса и повторений. Панель действий учитывает видимую область окна. Дуга отдыха использует прежнюю метку `restEnd`. Схемы, ключи хранилища, API и расчёт нагрузки сохранены.
- Публичная оболочка PWA обновлена до `ironix-shell-7`. Гостевой журнал привязан к браузеру и источнику, включая порт.
- Локально прошли TypeScript, ESLint, 58 тестов, сборка и 9 сценариев Chrome. Проверены переход с шестой версии кэша, офлайн-перезагрузка, анкета с открытием профиля и запись тренировки. Дополнительно путь от «Сегодня» до истории проверен в Playwright WebKit при 402 × 874.
- Облачный сценарий проверен с имитацией Auth и синхронизации в отдельной сборке. Физический iPhone, системная клавиатура iOS и реальный Supabase остаются непроверенными. В текущей команде Vercel проект `ironix` не найден. Ручной production-деплой не запускался.

---

## Архив передачи бесплатной беты (`beta/core`)

**Дата:** 19 декабря 2026 года
**Репозиторий:** [Ironixclub/ironix](https://github.com/Ironixclub/ironix)
**База:** `origin/main` (`e9743162c7d07ba7c9d836830248a6e7bd0b00e2`)
**Рабочая ветка:** `beta/core` (без слияния в `main`, без изменений production)

---

## 1. Что сделано по этапам

| Этап | Коммит | Содержание |
| --- | --- | --- |
| 1. Домен, станции, пауза, медиа-контракт | `8241a60` | `lib/media.ts` (строгая схема будущих медиа + безопасный офлайн-фолбэк для всех 69 упражнений); станции и способы учёта веса (`Station`, `LoadMode`, `comparisonKey`, `movementKey`, `approvalRecordKey`, совместимый с `001`/`003`); пауза занятия по абсолютным меткам (`elapsedWorkoutMs`, `pauseWorkout`, `resumeWorkout`); отмена подхода (`undoCompletedSet`); `hasConfiguredPlan`; отказ от автоматического `starter(today)` в `lib/storage.ts`; типизированный `SyncError` и повтор после refresh при 401; приоритеты `focus` для всех целей; будущие `planOverrides` без изменения истории; `diagnoseConstraints` и `secondaryExcluded`. |
| 2. Визуальная система и PWA | `c328ec4` | Светлый монохромный clinical blueprint в `app/globals.css` (`#f5f5f5` / `#fafafa` / `#ffffff` / `#0a0a0a` / `#737373` / `#e5e5e5`, `#e7000b` строго для ошибок/боли/удалений) с сохранением алиасов переменных Titanium Glass (`--fg`, `--muted`, `--ti`, `--edge`, `--metal`, `--panel`, `--radius`). Тёмная рамка для существующих WebP-атласов `.pose` и `.gear`. Обновлены `app/layout.tsx`, `app/manifest.ts`, `public/sw.js` (`ironix-shell-6` + `ironix-logo-dark.svg`) и `components/Body.tsx` (`danger`-режим для исключённых мышц). |
| 3–5. Основной путь и Club seam | `3f08d86` | `Welcome`, `Auth` (подтверждение почты, повторная отправка письма, строчная валидация), `ProfilePage` (без фальшивого «Атлета», переименование станций, очистка данных на общем устройстве). `App.tsx` (загрузка → Welcome/Auth/Session, конфликт черновика, 3 вкладки `Сегодня`/`План`/`Прогресс`, профиль через аватар, скрытые `Питание` и ИИ-чат, явный статус синхронизации). `Setup.tsx` (7 шагов, ползунки + −/+ + точный ввод с запятой/точкой, приоритеты для любой цели, «Временно без ног», диагностика конфликтов, предпросмотр первой недели, постепенная калибровка + опциональный отдельный замер). `Home.tsx` («Сегодня» с приоритетами и «План» на 4 недели с редактированием будущих дней и каталогом). `Active.tsx` + `SetPanel.tsx` (пауза занятия, опциональный секундомер подхода, станции, встроенные −/+, запись в одно нажатие, отмена/исправление, пропуск замера, защита от двойного тапа). `Mentor.tsx` (офлайн-справка без ИИ). `Progress.tsx` (пустое состояние с одним действием, 7/30/всё с интервалом дат, отдельный календарь, отдельные рекорды, детализация по станции). Club seam: `lib/club.ts` (флаг `NEXT_PUBLIC_CLUB_ENABLED`), `components/Club.tsx`, `app/api/club/route.ts`, `supabase/migrations/004_club_privacy.sql`, `tests/club.test.ts` и расширенный `tests/rls.test.ts`. |
| 6. Финализация, фиксы, UI/облачные тесты и документация | финальный коммит `beta/core` | Фикс учёта финального интервала паузы в `finish`/`finishAndStartNext` (`resumeWorkout`) и чистый переход на `welcome` при `SIGNED_OUT` в `components/App.tsx`; вынесение ошибок полей за пределы `<label>` и `aria-label` на кнопках опыта в `Setup.tsx` и `Account.tsx`; полировка переноса бейджа и ширины кнопок на `Home`; обновление всех 7 существующих Playwright-сценариев и добавление `tests/beta.mjs` + `tests/cloud.mjs`. |

---

## 2. Матрица проверок

Среда: macOS, Node.js `v24.14.1`, npm `11.11.0`, Google Chrome (эмуляция мобильных и десктопных ширин — **не физический iPhone**).

| Проверка | Команда / контекст | Статус |
| --- | --- | --- |
| TypeScript (strict) | `npm run check` | Пройдено |
| ESLint | `npm run lint` | Пройдено (0 ошибок, 0 предупреждений) |
| Модульные и RLS-тесты (PGlite `001`→`002`→`003`→`004`) | `npm test` | Пройдено (57/57) |
| Production-сборка (локальный режим без Supabase) | `npm run build` | Пройдено |
| Сквозные UI/PWA тесты (8 сценариев, 320/360/390/402/430/768/820/1024/1280/1440 px) | `npm run test:ui` на `127.0.0.1:3030` | Пройдено |
| Изолированная облачная сборка (мок Supabase Auth + `/api/sync`) | `BASE_URL=http://127.0.0.1:3031 node tests/cloud.mjs` | Пройдено (Welcome, signup confirmation, `/account`, ошибка сети + «Повторить», изоляция A/B) |
| Физический iPhone / Safari / системные клавиатуры | Требуется отдельный тест на устройстве | Не проверялось |
| Живой Supabase (SMTP, реальные письма, JWT, кросс-девайс A/B) | Требуется доступ к тестовому проекту | Заблокировано отсутствием доступов |
| Живой Vercel (`www.ironix.club`) и Preview URL | Проект `ironix` отсутствует в текущей сессии Vercel CLI (`cernaloid-4490s-projects`) | Заблокировано отсутствием доступов |

Вспомогательные серверные модули питания и ИИ-ассистента (`lib/nutrition.ts`, `lib/ai-server.ts`, `app/api/food`, `app/api/mentor`, `components/Nutrition.tsx`) **не удалены** и остаются покрыты `tests/nutrition.test.ts` и `tests/assistance.test.ts` внутри `npm test`. Точки входа в них в бесплатной бете скрыты (проверено в `tests/beta.mjs` и `tests/diary.mjs`).

---

## 3. Облако, Supabase и Vercel — что требуется вручную

В этой среде отсутствуют `.env.local`, CLI `supabase`, CLI `gh`, а в залогиненной команде Vercel (`cernaloid-4490s-projects`) нет проекта `ironix` (`www.ironix.club`). Значения секретов в репозиторий и логи не попадали.

### Порядок SQL-миграций (без reset базы)
Применяйте только недостающие миграции в тестовом проекте Supabase:
1. `supabase/migrations/001_ironix.sql` — таблица `public.athlete_records` и строгий owner-only RLS.
2. `supabase/migrations/003_meals.sql` — расширение допустимых ключей для совместимости с `meal:*`.
3. `supabase/migrations/002_club_connections.sql` — таблица связей `public.club_connections`.
4. `supabase/migrations/004_club_privacy.sql` — закрытые приглашения `club_invites`, блокировки `club_blocks`, лимиты, добровольная видимость `club_profiles` и `redeem_club_invite` (без доступа к `athlete_records`).

### Настройка Supabase Auth
1. Включить провайдер **Email** (подтверждение почты **не отключать**).
2. Настроить собственный SMTP (встроенный лимит Supabase не подходит для реальных внешних адресов).
3. В URL Configuration задать Site URL и Redirect URLs с путём `/account`:
   - `https://www.ironix.club/account`
   - `http://localhost:3000/account`
   - разрешённый Preview-адрес Vercel (например, `https://*-ironix*.vercel.app/account`).

### Настройка Vercel
1. Задать переменные окружения **до сборки** (в нужной среде Preview / Production):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `NEXT_PUBLIC_CLUB_ENABLED` — оставить пустым/`0` до проверки `002` и `004` на живой базе; включить `1` только после приёмки.
2. Выполнить **новую сборку** (переменные `NEXT_PUBLIC_*` вшиваются при сборке).

### Живая приёмка облака
1. Регистрация реального адреса → письмо подтверждения → возврат на `/account` → вход.
2. Сохранение плана и тренировки под пользователем A → потеря сети → повторная синхронизация (проверить отсутствие дублей по `workout:<id>`).
3. Вход под пользователем A на втором устройстве → история и настройки читаются.
4. Вход под пользователем B → записи пользователя A недоступны (0 строк).
5. Проверить выход на общем устройстве и явную очистку локального кэша.

---

## 4. Границы работы для команды

### Иосиф — раздел Club
Точка интеграции уже выделена и закрыта флагом `NEXT_PUBLIC_CLUB_ENABLED` (по умолчанию выключен):
- `lib/club.ts` — типы `ClubState`, `ClubMember`, `ClubInvite`, флаг `clubEnabled` и чистая функция `sharedFlame`.
- `app/api/club/route.ts` — GET/POST с проверкой Bearer JWT и пробросом JWT в Postgres (без `service_role`, `Cache-Control: private, no-store`).
- `components/Club.tsx` — экран закрытых кодов, принятия/удаления/блокировки и добровольного переключателя видимости имени и серии.
- `supabase/migrations/004_club_privacy.sql` — схема, триггеры лимитов/блокировки и RLS (покрыта PGlite в `tests/rls.test.ts`).
- Следующие шаги перед включением флага: прогон на живом Supabase с двумя/тремя реальными JWT, настройка rate-limit на уровне edge/API при росте аудитории.

### Astra — визуальная часть
- Все базовые токены и компоненты лежат в `app/globals.css` (блок `:root` + `@theme` + совместимые алиасы `--fg`, `--muted`, `--ti`, `--edge`, `--metal`, `--panel`, `--radius`).
- Карта мышц — `components/Body.tsx` (поддерживает проп `danger` для исключений).
- WebP-атласы упражнений и оборудования лежат в `public/*.webp` (тёмный фон рендеров, поэтому карточки `.pose` и `.gear` оформлены в тёмной рамке `#111112`). Подробности лицензий — [docs/ART.md](ART.md).
- Не трогать идентификаторы упражнений (`lib/catalog.ts`), индексы оборудования и логику в `lib/program.ts` / `lib/training.ts` / `lib/storage.ts`.

---

## 5. Публикация ветки и PR

```sh
git push -u origin beta/core
```
Затем открыть Pull Request из `beta/core` в `main` на GitHub (в текущей среде `gh` CLI не установлен).

---

## 6. Открытые блокеры и риски

1. **Нет доступов к живому Supabase и проекту `ironix` на Vercel** — облачный вход, SMTP, миграции и чтение истории с двух устройств не проверены на реальной инфраструктуре.
2. **Не проверено на физическом iPhone / Android** — все мобильные проверки (320, 390, 402, 430 px) выполнены в эмуляции Google Chrome.
3. **Разрешение конфликтов одновременной правки настроек/замеров** — действует правило последней записи для одного ключа.
4. **Незавершённый черновик тренировки** — хранится только локально на устройстве (интерфейс честно предупреждает об этом и не обещает облачного восстановления черновика).
5. **Методическая и экспертная проверка** — тексты техники (69 ID) и правила прогрессии не проходили независимую проверку тренером или врачом.
