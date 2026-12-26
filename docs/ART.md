# Иллюстрации IRONIX

Контуры в `lib/anatomy.json` адаптированы из [react-native-body-highlighter 3.2.0](https://www.npmjs.com/package/react-native-body-highlighter/v/3.2.0), bodyFront и bodyBack. [Лицензия MIT](../public/anatomy-LICENSE.txt).

Миниатюры в `public/movements.webp` из [Open Exercise Illustrations](https://github.com/hitmanrepo/open-exercise-illustrations/tree/2786aefa4b36a08faeca8114e0d1eb0af3ef6732), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Кадры images/ID/end.webp уменьшены до 260 × 208, собраны в атлас 6 × 7. Индексация с нуля по строкам. Картинки сгенерированы, служат только для распознавания упражнения. Не использовать как руководство по технике. Старые координаты сохранены.

| Ячейка | IRONIX | ID |
| --- | --- | --- |
| 0 | bench | bench-press |
| 1 | pulldown | lat-pulldown |
| 2 | press | dumbbell-shoulder-press |
| 3 | row | seated-cable-row |
| 4 | curl | biceps-curl |
| 5 | rope | tricep-pushdowns |
| 6 | goblet | goblet-squat |
| 7 | rdl | dumbbell-romanian-deadlift |
| 8 | bridge | glute-bridge |
| 9 | legs | leg-press |
| 10 | legcurl | leg-curl |
| 11 | calves | calf-raises |
| 12 | dbbench | dumbbell-chest-press |
| 13 | machine | chest-press-machine |
| 14 | push | push-up |
| 15 | fly | cable-crossover |
| 16 | pull | pull-up |
| 18 | yraise | prone-y-raise |
| 19 | lateral | lateral-raises |
| 20 | face | face-pulls |
| 22 | barcurl | barbell-curl |
| 23 | hammer | hammer-curls |
| 25 | dips | dips |
| 28 | wrist | dumbbell-wrist-curl |
| 30 | squat | squat |
| 31 | smith | smith-machine-squat |
| 32 | air | bodyweight-squat |
| 33 | ext | leg-extension |
| 35 | lunge | dumbbell-reverse-lunge |
| 36 | abduction | side-lying-leg-raise |
| 38 | crunch | crunches |
| 39 | deadbug | dead-bug |
| 40 | floor | dumbbell-floor-press |
| 41 | hinge | romanian-deadlift |

## Задняя проекция

Вручную уточнены верхняя, средняя и нижняя части трапециевидной мышцы, зоны лопаток, веерообразные широчайшие мышцы и парные поясничные области. Ориентиры сверены по [StatPearls — Trapezius](https://www.ncbi.nlm.nih.gov/sites/books/NBK518994/) и [Kenhub — Latissimus dorsi](https://www.kenhub.com/en/library/anatomy/latissimus-dorsi-muscle). Схема служит для выбора группы «Спина». Она не показывает глубину слоёв и индивидуальные границы прикрепления. Передняя проекция сохранена.

## Дополнительный атлас

В `public/equipment-moves.webp` 6 × 6 ячеек по 260 × 208, индексы 42–76 в `lib/illustrations.json`. Последняя ячейка свободна. Старые координаты сохранены. Для части движений применяются отдельные кадры из нового атласа ниже. Для steps, close и wall использованы кадры hamstring-walkout, knee-push-up и wall-slides. У остальных движений ID соответствует имени папки в том же источнике CC0 выше. Кадр end, кроме incline-dumbbell-press (start). Изображения показывают тип движения, ширину хвата и технику по ним не определяют.

Проверка оборудования по [Life Fitness Insignia](https://support.lifefitness.com/hc/en-us/articles/360043013553-Life-Fitness-Insignia-Series) и [Hammer Strength High Row](https://shop.lifefitness.com/products/hammer-strength-iso-lateral-high-row). Группы сопоставлены с метаданными библиотеки CC0. Уровень — фильтр приложения, не медицинское заключение.

## Обновление миниатюр

- Оборудование привязано к неизменяемому индексу в [gear-art.json](../lib/gear-art.json). В исходном `gear.webp` оставлены 14 используемых ячеек. Новый `gear-machines.webp` содержит 4 × 5 ячеек по 298 × 298 px. В ячейках 0–17 расположены тренажёры 15–32, в 18 — горизонтальная скамья для индекса 2. Ячейка 19 резервная. Наклонная скамья имеет отдельный индекс 29.
- Для десяти движений [movement-detail.json](../lib/movement-detail.json) имеет приоритет над [illustrations.json](../lib/illustrations.json). В `movement-detail.webp` расположены 5 × 2 кадра по 325 × 260 px. Это dbrow, kick, dbcalf, resist, fist, dbbench, bench, incline-bench-press, barcurl и floor. ID и исходные координаты остальных движений не менялись.
- Два новых атласа собраны для IRONIX из оригинальных генераций OpenAI ImageGen по визуальным образцам проекта. Для упаковки и кодирования WebP использован Sharp. Эти миниатюры служат только для распознавания движения и оборудования. Точность техники и конструкции тренажёров эксперт не подтверждал.
- В `npm run test:ui` сценарий [night.mjs](../tests/night.mjs) собирает обзорные листы из фактических миниатюр интерфейса в `test-results/night/machines.png` и `test-results/night/movements.png`.

## Материалы 2.0

Оригинальные материалы IRONIX. Отдельной открытой лицензии на новые работы не назначено. Атласы и прежние сведения о лицензиях сохранены. Карта мышц и фирменные иконки не перерисовывались.

- public/builds.webp — созданная для проекта с помощью OpenAI ImageGen иллюстрация шести взрослых манекенов в спортивной одежде. Равнозначные варианты m1–m3 и f1–f3. Это добровольное визуальное описание с 19 лет. Из него не выводятся измерения и рекомендации.
- public/motion/ID.mp4 и ID.webp — беззвучные ролики и постеры для bench, legs, pulldown, row, dbbench, curl, lateral. Авторские сцены IRONIX в scripts/render-motions.mjs. Исходная геометрия и анимация программные, внешних моделей и заимствованных кадров нет. H.264, 800 × 640, 16 кадров/с, 48 кадров. Постер соответствует кадру 12.
- Состояние reviewed в lib/media.ts означает визуальную проверку движения и кадрирования. Спортивный эксперт не подтверждал технику. Вид с одного ракурса, упрощённые контакты кистей и механизмы тренажёров. Для индивидуальных настроек используется руководство к конкретной станции. API resolveExerciseMedia по-прежнему не пропускает произвольные непроверенные медиа.
- Для повторного рендеринга на Windows в отдельном каталоге инструментов нужны three@0.180.0 и @ffmpeg-installer/win32-x64. В проекте нужны Playwright и Chrome с WebGL2. Запуск из корня через node scripts/render-motions.mjs <каталог-инструментов> <пустой-каталог-вывода> [proof]. Режим proof сохраняет контрольные кадры, полный режим также создаёт ролики. Постеры получены из кадров 12 через sharp.webp с quality 87. Эти зависимости не загружаются браузером пользователя.

## Анимации Titanium r002 (ветка для ревью)

- В `public/motion/` на локальной ветке `feat/r002-motions-review` добавлены 17 роликов из пакета `r002`, совпадающих с каталогом из 69 упражнений:
  - заменены 3 прежних программных ролика: `curl`, `lateral`, `dbbench`;
  - добавлены 14 новых: `wrist`, `incline-dumbbell-press`, `press`, `chest-supported-dumbbell-row`, `push`, `close`, `crunch`, `abduction`, `air`, `goblet`, `lunge`, `ext`, `seated-leg-curl`, `hip-abduction-machine`;
  - сохранены 4 прежних программных ролика: `bench`, `legs`, `pulldown`, `row`; всего в `lib/media.ts` 21 упражнение с видео;
  - `hip-adduction-machine` не включён (`catalog: false`, отсутствует в текущем каталоге), эталоны `AN01` (`hammer`, `pulldown`) и партии `HOLD` (`AN14`–`AN16`) не затрагивались.
- Формат: H.264 (`yuv420p`), 720 × 720, 24 кадров/с, без звука. Длительность 5 с (120 кадров), кроме `lunge` — 8 с (192 кадра). Постеры `720 × 720` WebP получены через `ffmpeg` и `sharp` (`quality: 87`) из кадра пикового сокращения (кадр 50 для 120-кадровых роликов, кадр 48 для `lunge`).
- Уведомления об источниках и проверке прав до внешнего выпуска:
  - **Silver Sentinel / Titanium:** исходная модель создана в Meshy. До внешнего релиза владелец подтверждает статус Private или CC BY 4.0 в аккаунте Meshy (при CC BY 4.0 сохраняется атрибуция и уведомление об изменениях геометрии подошв, весов, UV, деформаций и анимации IRONIX).
  - **MHR 1.2.2 LOD 1** (Meta Platforms, Inc. and affiliates, [Apache License 2.0](https://github.com/facebookresearch/MHR/blob/v1.2.2/LICENSE)) использована для локальной калибровочной таблицы локтей `v006`. Пакет MHR и исходные веса не распространяются.
  - **Оборудование `J`, `K`, `H`:** адаптировано IRONIX из [Adjustable Bench](https://vinish-models.pages.dev/gym-equipment/adjustable-bench.glb) и [Lat Pulldown](https://vinish-models.pages.dev/gym-equipment/lat-pulldown.glb) автора [vinish.dev](https://vinish.dev/free-3d-models/gym-equipment) по лицензии [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (изменены рамы, сиденья, упоры, трассы тросов, стеки и материалы Graphite/Titanium/Vinyl; одобрение автора не подразумевается).
  - **Гантели `D`:** геометрия из локального `01-Hammer.blend`. Права на перераспространение не подтверждены исходными файлами и требуют проверки владельцем до внешнего релиза.
- Статус: локальная ветка `feat/r002-motions-review` для ревью Иосифом и проверки прав; не опубликована в `origin/main`. Техника спортивным экспертом не утверждена.
