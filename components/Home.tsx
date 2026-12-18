import { useState } from "react"
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Dumbbell,
  Ellipsis,
  Flame,
  Layers3,
  Maximize2,
  Play,
  Plus,
  Settings2,
  Trophy,
  Weight,
} from "lucide-react"
import {
  add,
  dateLabel,
  local,
  monday,
  weekDays,
  countExercises,
  type Plan,
  type Data,
  type Workout,
} from "@/lib/model"
import { calibration, formatChoice, formats, generate, isPaused, streak } from "@/lib/program"
import { goals, exercise, muscles, type Muscle } from "@/lib/catalog"
import { totals, total, achievements as milestones, last } from "@/lib/training"
import { Body } from "./Body"
import { VolumeInfo, Details, ExRow, Modal } from "./Shared"
export type Screen =
  | "home"
  | "nutrition"
  | "plan"
  | "library"
  | "progress"
  | "profile"
  | "active"
  | "setup"
  | "report"
  | "auth"
export type HomeProps = {
  data: Data
  plans: Plan[]
  today: string
  draft?: Workout
  go: (screen: Screen) => void
  start: (plan?: Plan) => void
  report: (w: Workout) => void
  review?: Plan
  postpone: () => void
}
const unique = <T,>(arr: T[]) => Array.from(new Set(arr))
function groupNames(groups: Muscle[]) {
  const names = unique(
    groups.map((g) =>
      ["biceps", "triceps", "forearm"].includes(g) ? "Руки" : g === "ham" ? "Бицепс бедра" : muscles[g],
    ),
  )
  return names.slice(0, 4).join(" · ") + (names.length > 4 ? " +" + (names.length - 4) : "")
}
function Week({ data, today, go }: Pick<HomeProps, "data" | "today" | "go">) {
  const workouts = data.history.filter((w) => w.date >= monday(today) && w.date <= today)
  const sum = totals(workouts)
  const goal = data.settings!.profile.days.length,
    n = workouts.length,
    chain = streak(data, today)
  return (
    <section className="panel week">
      <div className="between">
        <h2>Эта неделя</h2>
        <button className="circle small" aria-label="Открыть прогресс" onClick={() => go("progress")}>
          <ArrowUpRight />
        </button>
      </div>
      <div className="weekcore">
        <div className="weekRing">
          <svg viewBox="0 0 124 124">
            <circle cx="62" cy="62" r="55" stroke="#323233" />
            <circle
              cx="62"
              cy="62"
              r="55"
              stroke="#d6c9b7"
              pathLength="100"
              strokeDasharray={Math.min(100, (n / goal) * 100) + " 100"}
              strokeLinecap={n ? "round" : "butt"}
            />
          </svg>
          <div>
            <b>
              {n}
              <span> / {goal}</span>
            </b>
            <small>тренировок</small>
          </div>
        </div>
        <div className="metrics">
          <div>
            <Clock3 />
            <span>Время</span>
            <b>{Math.round(sum.ms / 60000)} мин</b>
          </div>
          <div>
            <Weight />
            <span>
              Объём
              <VolumeInfo />
            </span>
            <b>{+sum.volume.toFixed(1)} кг</b>
          </div>
          <div>
            <Layers3 />
            <span>Подходы</span>
            <b>{sum.sets}</b>
          </div>
        </div>
      </div>
      <button className="streak" onClick={() => go("profile")}>
        <span className="fire">
          <Flame />
        </span>
        <span className="grow">
          <b>Серия тренировок</b>
          <small>{isPaused(data.settings, today) ? "На паузе" : "По вашему расписанию"}</small>
        </span>
        <strong>{chain}</strong>
        <ChevronRight />
      </button>
    </section>
  )
}
export function Home(props: HomeProps) {
  if ((!props.data.settings!.profile.name && !props.draft) || props.data.settings?.needsCalibration)
    return <FirstSession {...props} />
  return <Dashboard {...props} />
}

function FirstSession({ data, today, plans, draft, start, go }: HomeProps) {
  const p = data.settings!.profile
  const ready = !!p.name
  const choice = formatChoice(p, data)
  const week =
    ready && !draft ? generate({ ...p, start: add(today, 1) }, today, data).slice(0, p.days.length) : []
  const session = calibration(p, today, data)
  const demo = plans.find((d) => d.ids.length && d.date >= today) ?? plans.find((d) => d.ids.length)
  const paused = isPaused(data.settings, today)
  const continuing = !!draft?.calibration
  const canStart = !!draft || (!paused && session.ids.length > 0)
  const [detail, show] = useState("")
  const ids = continuing ? draft.items.map((m) => m.id) : session.ids
  return (
    <div className="firstSession">
      <div className="welcome">
        <div>
          <div className="date">{dateLabel(today, true)}</div>
          <h1>{ready ? "Привет, " + p.name + "!" : "Мой план"}</h1>
        </div>
      </div>
      <div className="introLayout">
        <article className="introCard panel">
          <div className="kicker">
            {ready ? "02 / 03" : "01 / 03"} <span /> {ready ? "Стартовые веса" : "Первый шаг"}
          </div>
          <h2>{ready ? "Калибровочная тренировка" : "План под ваш ритм"}</h2>
          <p>
            {!ready
              ? "Выберите цель, дни занятий и оборудование. Остальное подберём по вашим ответам."
              : draft && !continuing
                ? "У вас есть другое занятие. Завершите его или отмените черновик, чтобы перейти к калибровке."
                : !canStart
                  ? paused
                    ? data.settings?.restDays?.includes(today)
                      ? "Сегодня день отдыха. Калибровка будет доступна завтра."
                      : "План на паузе. Возобновите его в профиле."
                    : "Нет подходящих упражнений. Проверьте оборудование и ограничения."
                  : "Запишите комфортный вес и повторения. Проверять максимум не нужно. При боли остановитесь."}
          </p>
          {ready && canStart && (!draft || continuing) && (
            <div className="facts">
              <span>
                <Dumbbell />
                {countExercises(ids.length)}
              </span>
              <i />
              <span>
                <Clock3 />
                {continuing ? total(draft).sets + " подх. готово" : "≈ " + session.minutes + " мин"}
              </span>
            </div>
          )}
          <button
            className="primary"
            onClick={() =>
              !ready
                ? go("setup")
                : draft
                  ? go("active")
                  : canStart
                    ? start(session)
                    : go(paused ? "profile" : "setup")
            }
          >
            {ready && canStart ? <Play fill="currentColor" /> : <Settings2 />}
            {!ready
              ? "Настроить план"
              : draft
                ? continuing
                  ? "Продолжить"
                  : "Продолжить · " + draft.title
                : canStart
                  ? "Начать калибровку"
                  : paused
                    ? "Открыть профиль"
                    : "Изменить настройки"}
          </button>
          {week.length > 0 && (
            <div className="weekPreview">
              <b>
                {goals[p.goal]} · {formats[choice.style][0]}
              </b>
              <small>
                {choice.style === choice.recommended
                  ? choice.reason
                  : "По вашему выбору. " + formats[choice.style][1]}
              </small>
              <small>
                Первая неделя · занятий по расписанию — {week.filter((d) => d.ids.length).length}
              </small>
              {week.map((d) => (
                <div key={d.date} className="between">
                  <span>
                    {dateLabel(d.date)} · {d.title}
                  </span>
                  <span>{d.minutes ? d.minutes + " мин" : "Отдых"}</span>
                </div>
              ))}
              <small>
                Стартовые веса определим после калибровки. Дни и состав могут измениться с учётом
                восстановления.
              </small>
            </div>
          )}
        </article>
        <section className="introList">
          {ready ? (
            <>
              <div className="between">
                <h2>Упражнения</h2>
                <button className="link" onClick={() => go("setup")}>
                  Изменить план
                </button>
              </div>
              {ids.map((id) => (
                <ExRow id={id} key={id} click={() => show(id)} />
              ))}
              <small>После калибровки откроется личный план на четыре недели.</small>
            </>
          ) : (
            <>
              <h2>Как это работает</h2>
              {["Настройка плана", "Калибровочная тренировка", "Личный план на 4 недели"].map(
                (v, i) => (
                  <div className="introStep" key={v}>
                    <span>0{i + 1}</span>
                    {v}
                  </div>
                ),
              )}
              {demo && !paused && (
                <button
                  className="link mt-3"
                  onClick={() => start({ ...demo, title: "Демо · " + demo.title })}
                >
                  Демо · {demo.title}
                  <ChevronRight />
                </button>
              )}
            </>
          )}
        </section>
      </div>
      {detail && <Details id={detail} data={data} close={() => show("")} />}
    </div>
  )
}
function Dashboard(props: HomeProps) {
  const { today, plans, data, draft, go, start, report } = props
  const [selected, select] = useState(today),
    [popup, open] = useState(""),
    [detail, show] = useState(""),
    [peek, setPeek] = useState<Plan>(),
    [region, highlight] = useState<Muscle | "">("")
  const p = data.settings!.profile
  const day = plans.find((s) => s.date === selected),
    paused = isPaused(data.settings, selected)
  const resting = data.settings?.restDays?.includes(selected)
  const plan = paused ? undefined : day
  const logged = data.history.find((w) => w.date === selected)
  const done =
    data.history.find((w) => w.planned === selected) ?? (!resting && !plan ? logged : undefined)
  const running = draft && selected === today
  const ids = running
    ? draft.items.map((m) => m.id)
    : done
      ? done.items.map((m) => m.id)
      : (plan?.ids ?? [])
  const main = unique(ids.map((id) => exercise(id).main))
  const first = monday(selected),
    now = selected === today
  const available = plan && plan.ids.length > 0
  const title = running
    ? draft.title
    : done
      ? done.title
      : paused
        ? resting
          ? "День отдыха"
          : "План на паузе"
        : available
          ? plan.title
          : "День отдыха"
  const upcoming = plans.at(-1)!.date
  const next = [...plans, ...generate(p, add(upcoming, 28), data)].find(
    (x) =>
      x.date > selected &&
      x.date >= today &&
      x.ids.length &&
      !isPaused(data.settings, x.date) &&
      !data.history.some((w) => w.planned === x.date),
  )
  const achievements = milestones(data.history).slice(0, 3)
  return (
    <>
      <div className="welcome">
        <div>
          <div className="date">{dateLabel(selected, true)}</div>
          <h1>{p.name ? "Привет, " + p.name + "!" : "Мой план"}</h1>
        </div>
        <div className="calendar">
          <button
            disabled={first <= monday(plans[0].date)}
            aria-label="Предыдущая неделя"
            onClick={() => {
              select(add(selected, -7))
              highlight("")
            }}
          >
            <ChevronLeft />
          </button>
          {weekDays.map((name, i) => {
            const d = add(first, i),
              logged = data.history.some((w) => w.date === d),
              planned = plans.find((s) => s.date === d && s.ids.length) && !isPaused(data.settings, d)
            return (
              <button
                key={d}
                aria-label={dateLabel(d)}
                aria-pressed={selected === d}
                className={"day " + (selected === d ? "selected" : "")}
                onClick={() => {
                  select(d)
                  highlight("")
                }}
              >
                <span>{name}</span>
                <b>{local(d).getDate()}</b>
                {logged ? <Check /> : <i className={planned ? "dot" : ""} />}
              </button>
            )
          })}
          <button
            disabled={first >= monday(plans.at(-1)!.date)}
            aria-label="Следующая неделя"
            onClick={() => {
              select(add(selected, 7))
              highlight("")
            }}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      {draft && !running && (
        <button className="secondary mb-4 w-full" onClick={() => go("active")}>
          <Play />
          Продолжить · {draft.title}
        </button>
      )}
      <div className="dashboard">
        <article className="hero panel">
          <div className="between">
            <span className="kicker">
              <i />
              {running
                ? "Идёт тренировка"
                : done
                  ? "Завершено · " + dateLabel(selected)
                  : now
                    ? available
                      ? "Сегодня по плану"
                      : "Сегодня"
                    : dateLabel(selected, true)}
            </span>
            <button className="circle" aria-label="Меню тренировки" onClick={() => open("options")}>
              <Ellipsis />
            </button>
          </div>
          <div className={"heroTitle " + (title.length > 14 ? "long" : "")}>
            <h2>{title}</h2>
            <p>
              {main.length
                ? groupNames(main)
                : running
                  ? "Добавьте первое упражнение"
                  : paused
                    ? resting
                      ? "Сегодня отдыхаем. Серия сохранится."
                      : "Возобновите план в профиле"
                    : day && !day.ids.length
                      ? "Дайте мышцам восстановиться"
                      : selected < p.start || selected > add(plans.at(-1)!.date, 6)
                        ? "День отдыха вне текущего блока"
                        : next
                          ? now
                            ? "Время на восстановление"
                            : "Далее · " + dateLabel(next.date) + " · " + next.title
                          : "Время на восстановление"}
            </p>
          </div>
          {now && !done && !running && plan?.reason && <small>{plan.reason}</small>}
          <div className="facts">
            {!!ids.length && (
              <>
                <span>
                  <Clock3 />
                  {running
                    ? "В процессе"
                    : done
                      ? total(done).ms < 60000
                        ? "Менее минуты"
                        : Math.round(total(done).ms / 60000) + " мин"
                      : plan?.minutes + " мин"}
                </span>
                <i />
                <span>
                  <Dumbbell />
                  {countExercises(ids.length)}
                </span>
              </>
            )}
          </div>
          <div className="heroActions">
            {running ? (
              <button className="primary" onClick={() => go("active")}>
                <Play fill="currentColor" />
                Продолжить
              </button>
            ) : done ? (
              <button className="primary" onClick={() => report(done)}>
                Результаты
                <ArrowUpRight />
              </button>
            ) : resting || (now && !available && !paused) ? (
              <button className="secondary" onClick={() => go("plan")}>
                Посмотреть расписание
              </button>
            ) : paused ? (
              <button className="primary" onClick={() => go("profile")}>
                Открыть профиль
              </button>
            ) : !now && available && !draft ? (
              <button className="primary" onClick={() => start(plan)}>
                <Play fill="currentColor" />
                Выполнить сегодня вне плана
              </button>
            ) : !now ? (
              <button
                className="primary"
                onClick={() => {
                  select(today)
                  highlight("")
                }}
              >
                <CalendarDays />
                На сегодня
              </button>
            ) : (
              <button className="primary" onClick={() => start(available ? plan : undefined)}>
                <Play fill="currentColor" />
                {available ? "Начать тренировку" : "Свободная тренировка"}
              </button>
            )}
            {!now && ((available && !draft) || done || paused) && (
              <button
                className="link"
                onClick={() => {
                  select(today)
                  highlight("")
                }}
              >
                Сегодня
              </button>
            )}
          </div>
          {!running && logged && logged.id !== done?.id && (
            <button className="link" onClick={() => report(logged)}>
              Результаты · {logged.title}
            </button>
          )}
          {now && !running && next && (done || !available) && (
            <button className="nextSession" onClick={() => open("next")}>
              <span>
                <small>Далее · {dateLabel(next.date, true)}</small>
                {next.title} · {next.minutes} мин
              </span>
              <ChevronRight />
            </button>
          )}
        </article>
        <Week {...props} />
        <section className="panel content exercises">
          <div className="between">
            <h2>
              {ids.length ? "Упражнения" : "План тренировок"}{" "}
              {!!ids.length && <span className="badge">{ids.length}</span>}
            </h2>
            <button className="link" onClick={() => go("plan")}>
              Весь план <ChevronRight />
            </button>
          </div>
          {region && (
            <button className="chip on" onClick={() => highlight("")}>
              {muscles[region]} · Сбросить
            </button>
          )}
          {ids.length ? (
            ids
              .filter((id) => !region || exercise(id).main === region)
              .map((id) => (
                <ExRow
                  key={id}
                  id={id}
                  target={
                    (running ? draft : done)?.items.find((m) => m.id === id)?.target ?? plan?.target
                  }
                  click={() => show(id)}
                />
              ))
          ) : (
            <div className="empty">
              <CalendarDays />
              Посмотрите расписание на четыре недели или настройте программу.
              <button className="secondary" onClick={() => go("setup")}>
                Настроить план
              </button>
            </div>
          )}
        </section>
        <aside className="stack">
          {now && !!props.review?.ids.length && (
            <section className="panel content stack">
              <h2>Сверить рабочие веса?</h2>
              <small>
                Прошло четыре недели. Сравните комфортные подходы без проверки максимума. Можно
                продолжать обычный план.
              </small>
              <button className="secondary" onClick={() => start(props.review)}>
                Повторная калибровка
              </button>
              <button className="link" onClick={props.postpone}>
                Напомнить через неделю
              </button>
            </section>
          )}
          {!!ids.length && (
            <section className="panel content">
              <div className="between">
                <h2>Карта мышц</h2>
                <button
                  className="circle small"
                  aria-label="Увеличить карту"
                  onClick={() => open("body")}
                >
                  <Maximize2 />
                </button>
              </div>
              <Body
                selected={region ? [region] : main}
                toggle={(m) => {
                  if (main.includes(m)) highlight(m === region ? "" : m)
                  else open("body")
                }}
              />
              <div className="legend">
                <i />
                {region ? muscles[region] : "Основная нагрузка"}
              </div>
            </section>
          )}
          <section className="panel content">
            <h2>Достижения</h2>
            {achievements.length ? (
              achievements.map(({ w, m }) => (
                <button className="item" key={w.id + m.id} onClick={() => report(w)}>
                  <Trophy />
                  {exercise(m.id).name}
                  <ChevronRight />
                </button>
              ))
            ) : (
              <p className="row mt-4">
                <Trophy />
                {data.history.length ? "Первая тренировка сохранена" : "Здесь появятся ваши рекорды"}
              </p>
            )}
          </section>
          {!p.name && (
            <button className="secondary" onClick={() => go("setup")}>
              <Settings2 />
              Настроить профиль
            </button>
          )}
        </aside>
      </div>
      {detail && (
        <Details
          id={detail}
          data={data}
          close={() => {
            show("")
            setPeek(undefined)
          }}
          target={peek?.target ?? plan?.target}
          planTitle={peek?.title ?? (!running && !done ? plan?.title : undefined)}
        />
      )}
      {popup && (
        <Modal
          title={
            popup === "next" && next
              ? next.title
              : popup === "body"
                ? "Основная нагрузка"
                : "Тренировка"
          }
          close={() => open("")}
        >
          {popup === "next" && next ? (
            <>
              <small>
                {dateLabel(next.date, true)} · {next.minutes} мин
              </small>
              {next.ids.map((id) => (
                <ExRow
                  key={id}
                  id={id}
                  target={next.target}
                  click={() => {
                    open("")
                    setPeek(next)
                    show(id)
                  }}
                />
              ))}
            </>
          ) : popup === "body" ? (
            <>
              <Body zoom selected={main} />
              <div className="row wrap">
                {main.map((g) => (
                  <button
                    className="chip"
                    key={g}
                    onClick={() => {
                      highlight(g)
                      open("")
                      document.querySelector(".exercises")?.scrollIntoView()
                    }}
                  >
                    {muscles[g]}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <button
                className="secondary"
                onClick={() => {
                  open("")
                  start()
                }}
              >
                <Plus />
                {draft ? "Вернуться в тренировку" : "Свободная тренировка"}
              </button>
              <button className="secondary" onClick={() => go("plan")}>
                <CalendarDays />
                Весь план
              </button>
              <button className="secondary" onClick={() => go("setup")}>
                <Settings2 />
                Настроить программу
              </button>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
export function Plans(props: HomeProps) {
  const { plans, data, today, start, go, draft, report } = props
  const [opened, set] = useState(plans.find((s) => s.date >= today)?.date ?? ""),
    [detail, show] = useState("")
  return (
    <div className="stack plans">
      <div className="between wrap">
        <h1>Тренировки</h1>
        <button className="primary" onClick={() => start()}>
          <Plus />
          {draft ? "Продолжить" : "Свободная тренировка"}
        </button>
      </div>
      <div className="between wrap">
        <h2>Программа на 4 недели</h2>
        <button className="link" onClick={() => go("setup")}>
          <Settings2 />
          Настроить план
        </button>
      </div>
      {!data.settings?.profile.name && (
        <p>Демо для зала. Настройте профиль, чтобы учесть ваш опыт, расписание и ограничения.</p>
      )}
      <div className="planGrid">
        {[0, 1, 2, 3].map((i) => (
          <section key={i} className="panel content planWeek">
            <div className="kicker">Неделя {i + 1}</div>
            {plans.slice((i * plans.length) / 4, ((i + 1) * plans.length) / 4).map((plan) => {
              const { date, ids, target: t } = plan,
                done = data.history.find((w) => w.planned === date),
                pause = isPaused(data.settings, date)
              return (
                <div key={date}>
                  <button
                    aria-expanded={opened === date}
                    className="item"
                    onClick={() => set(opened === date ? "" : date)}
                  >
                    <CalendarDays />
                    <span className="grow">
                      <b>
                        {dateLabel(date, true)} {date === today && " · Сегодня"}
                      </b>
                      <small>
                        {pause
                          ? "Пауза"
                          : plan.title +
                            " · " +
                            countExercises(ids.length) +
                            " · " +
                            plan.minutes +
                            " мин"}
                      </small>
                    </span>
                    {done ? <Check /> : <ChevronRight />}
                  </button>
                  {opened === date && (
                    <div className="stack pb-4">
                      {done ? (
                        <button className="secondary" onClick={() => report(done)}>
                          Результаты
                        </button>
                      ) : pause ? (
                        data.settings?.restDays?.includes(date) ? (
                          <p>День отдыха · серия сохраняется.</p>
                        ) : (
                          <button className="secondary" onClick={() => go("profile")}>
                            Управление паузой
                          </button>
                        )
                      ) : ids.length ? (
                        <>
                          {plan.reason && <small>{plan.reason}</small>}
                          <p>
                            Отдых {t.rest} с · Оставьте {t.rir} повтора в запасе
                          </p>
                          <div>
                            {ids.map((id) => (
                              <ExRow
                                key={id}
                                id={id}
                                previous={last(data.history, id)}
                                target={t}
                                click={() => show(id)}
                              />
                            ))}
                          </div>
                          <button className="primary" onClick={() => start(plan)}>
                            {draft
                              ? "Продолжить тренировку"
                              : date === today
                                ? "Начать тренировку"
                                : "Выполнить сегодня вне плана"}
                          </button>
                        </>
                      ) : (
                        <p>
                          Нет подходящих упражнений. Проверьте оборудование и ограничения или отдохните.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        ))}
      </div>
      {detail && (
        <Details
          id={detail}
          data={data}
          close={() => show("")}
          planTitle={plans.find((s) => s.date === opened)?.title}
          target={plans.find((s) => s.date === opened)?.target}
        />
      )}
    </div>
  )
}
