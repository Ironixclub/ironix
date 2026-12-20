# Работа с IRONIX

Инструкции относятся ко всему репозиторию. Начните с [README](README.md) и [передачи проекта](docs/HANDOFF.md).

При изменении пользовательских сценариев сверяйтесь с [продуктовыми решениями](docs/PRODUCT-DECISIONS.md).

## Среда и проверки

- Используйте Node.js 24 и npm 11. Устанавливайте зависимости командой `npm ci`. При изменении зависимостей обновляйте и проверяйте `package-lock.json`.
- Для разработки запустите `npm run dev`. Гостевой сценарий должен работать в чистой папке без переменных окружения.
- Перед передачей изменений выполните `npm run check`, `npm run lint`, `npm test` и `npm run build`. Укажите проверки, которые не удалось выполнить.
- Для изменений интерфейса и сохранения данных запустите production-сервер командой `npm run start -- --hostname 127.0.0.1 --port 3030`. В другом терминале запустите `npm run test:ui`. Нужен установленный Google Chrome. Если порт занят, задайте другой порт и передайте тот же адрес через `BASE_URL`.
- Не запускайте сборку поверх той же папки `.next`, которую обслуживает активный production-процесс. Для независимой проверки используйте чистую копию.
- Команда `npm run brand` перегенерирует SVG и PNG из `scripts/brand.mjs`. После изменений проверьте все варианты логотипа.

## Границы модулей

- Строгий TypeScript. Логику расписания и нагрузки держите в `lib/program.ts` и `lib/training.ts`. Тестируйте её без браузера в `tests/*.test.ts`.
- Клиентские экраны находятся в `components/`. Координация сеанса и переходов — в `App.tsx`. Серверный API — в `app/api/`. Хранение и согласование изменений — в `lib/storage.ts`.
- Сохраняйте идентификаторы упражнений и порядок индексов оборудования. На них ссылаются журнал, профиль и атлас. Изменения формата данных требуют миграции и проверки чтения старых записей.
- Сохраняйте русский интерфейс, метрические единицы и локальные календарные даты. Проверяйте узкий экран, ввод одной рукой, клавиатурный фокус и доступные названия кнопок.
- Используйте переменные Titanium Glass в `app/globals.css`, компоненты из `Shared.tsx` и Lucide. Не добавляйте вымышленных достижений, весов или показателей.

## Надёжность и приватность

- Изменения подхода записываются локально до сети. Время вычисляется по абсолютным меткам. Повторная отправка той же тренировки сохраняет её идентификатор.
- Не повышайте нагрузку без подтверждения. Сохраняйте блокировку при боли и паузы серии. Алгоритмические советы не обозначайте как ответы модели.
- Не включайте в коммиты секреты, данные аккаунтов, выгрузки браузера или реальные замеры. Не записывайте токены и содержимое профиля в журналы. В `.env.example` оставляйте только названия переменных.
- Изменения базы оформляйте новой миграцией в `supabase/migrations/`. Проверяйте RLS для гостя, владельца и второго пользователя. Не используйте сервисный ключ для обхода политик.
- Для правок PWA проверяйте офлайн-перезагрузку, обновление кэша и отсутствие приватных ответов в Cache Storage.

## Совместная работа

Проверьте `git status` и историю перед началом работы. Сохраняйте чужие правки. Не переписывайте общую историю. Перед публикацией изучите `git diff --cached` и `git diff --cached --check`. Обновляйте README при изменении запуска или окружения, а HANDOFF при изменении архитектуры, рисков и статуса интеграций.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
