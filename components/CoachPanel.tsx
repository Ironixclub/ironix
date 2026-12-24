import { useState } from "react"
import { ArrowRightLeft, CalendarCheck, ChevronRight, RefreshCw, ShieldCheck, Sparkles } from "lucide-react"
import { exercise, muscles } from "@/lib/catalog"
import {
  countExercises,
  dateLabel,
  type CycleReport,
  type Data,
  type Plan,
  type TrainingCycle,
} from "@/lib/model"
import {
  calibration,
  calibrationGuidance,
  calibrationPart2,
  calibrationSlots,
} from "@/lib/program"
import { buildRealisticMonthlyGoals, computeCycleFactualMetrics } from "@/lib/cycle"
import { Modal } from "./Shared"

export type CoachActionResult = {
  ok: boolean
  source?: "deepseek" | "algorithm"
  modelUsed?: string | null
  fallbackReason?: string
  cached?: boolean
  error?: string
  cycle?: TrainingCycle
  report?: CycleReport
  usage?: {
    promptTokens: number
    completionTokens: number
    cachedTokens: number
    estimatedCostUsd: number
  }
}

export function CalibrationSelectorCard({
  part,
  data,
  today,
  hasDraft,
  cloudConnected,
  onStart,
  onOpenDraft,
  onPreview,
}: {
  part: 1 | 2
  data: Data
  today: string
  hasDraft: boolean
  cloudConnected?: boolean
  onStart: (plan: Plan) => void
  onOpenDraft?: () => void
  onPreview?: (plan: Plan) => void
}) {
  const [overrides, setOverrides] = useState<Record<number, string>>({})
  const [picking, setPicking] = useState(false)

  const profile = data.settings?.profile
  if (!profile) return null

  const slots = calibrationSlots(profile, data, part, overrides)
  const plan =
    part === 1
      ? calibration(profile, today, data, overrides)
      : calibrationPart2(profile, today, data, overrides)

  if (!plan.ids.length) return null

  const guidance = calibrationGuidance(profile)
  const workSetsTotal = plan.ids.length * plan.target.sets

  return (
    <article className="trainingCard">
      <small className="eyebrow">
        {part === 1
          ? `Калибровка · Часть 1 из 2 · Верх тела · ${countExercises(plan.ids.length)}`
          : `Калибровка · Часть 2 из 2 · Низ и корпус · ${countExercises(plan.ids.length)}`}
      </small>
      <strong>{plan.title}</strong>
      <small>{guidance}</small>
      <small>
        {plan.ids.length} упр. · разминка + {workSetsTotal} раб. подх. · отдых {plan.target.rest} с · ≈{" "}
        <b>{plan.minutes} мин</b>
      </small>
      <small>
        Подходы сохраняются сразу — можно поставить на паузу и продолжить в другой день
        {cloudConnected ? " с любого устройства" : ""}.
      </small>

      {picking && (
        <div className="stack" style={{ gap: 8, marginTop: 4 }}>
          <small>
            <b>Выберите удобное упражнение для каждой группы (2–3 варианта):</b>
          </small>
          {slots.map((slot, idx) => (
            <div key={slot.group + "-" + idx} className="stack" style={{ gap: 4 }}>
              <small style={{ opacity: 0.78 }}>{muscles[slot.group]}</small>
              <div className="row wrap" style={{ gap: 6 }}>
                {slot.options.map((exId) => {
                  const active = slot.selectedId === exId
                  return (
                    <button
                      key={exId}
                      type="button"
                      className={"chip " + (active ? "on" : "")}
                      aria-pressed={active}
                      style={{ minHeight: 34, fontSize: 12 }}
                      onClick={() => setOverrides((prev) => ({ ...prev, [idx]: exId }))}
                    >
                      {exercise(exId).name}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="primary"
        onClick={() => (hasDraft && onOpenDraft ? onOpenDraft() : onStart(plan))}
      >
        {hasDraft
          ? "Перейти к активной тренировке"
          : part === 1
            ? "Начать калибровку · Часть 1"
            : "Начать калибровку · Часть 2"}
      </button>

      <div className="cardPair">
        <button type="button" onClick={() => setPicking((v) => !v)}>
          <ArrowRightLeft size={15} />
          {picking ? "Скрыть выбор" : "Выбрать упражнения"}
        </button>
        {onPreview && (
          <button type="button" onClick={() => onPreview(plan)}>
            Подробнее
          </button>
        )}
      </div>
    </article>
  )
}

export function CoachConsentModal({
  mode,
  busy,
  error,
  hasCloudAuth,
  close,
  onRun,
}: {
  mode: "initial" | "next_cycle"
  busy: boolean
  error: string
  hasCloudAuth: boolean
  close: () => void
  onRun: (useAi: boolean) => void
}) {
  const [consentChecked, setConsentChecked] = useState(true)

  return (
    <Modal
      title={mode === "initial" ? "Составить план на месяц" : "Итоги месяца и новый цикл"}
      close={close}
    >
      <div className="stack" style={{ gap: 10 }}>
        <p>
          {mode === "initial"
            ? "После завершения калибровки тренер соберёт структурированный 4-недельный план с рабочими весами, повторениями, отдыхом и плавной прогрессией."
            : "Подведём объективный итог по фактическим записям из журнала и соберём следующую 4-недельную программу в одном запросе."}
        </p>

        <div className="noticeBox stack" style={{ gap: 6 }}>
          <b className="row" style={{ gap: 6 }}>
            <ShieldCheck size={16} />
            Что передаётся модели DeepSeek (обезличенно)
          </b>
          <small>
            Только тренировочные параметры: возрастная группа, уровень, цель, расписание, доступный
            инвентарь, исключённые группы мышц и числовые результаты калибровки / цикла.
          </small>
          <small>
            <b>Не передаются:</b> имя, почта, контакты, друзья, идентификаторы аккаунта и личные заметки.
            Обычные тренировки и статистика работают без AI.
          </small>
        </div>

        {hasCloudAuth ? (
          <label className="row" style={{ gap: 8, alignItems: "flex-start" }}>
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
            />
            <small>
              Разрешаю обезличенную обработку тренировочных параметров AI-тренером DeepSeek для
              составления и анализа месячного плана (можно отозвать в профиле).
            </small>
          </label>
        ) : (
          <small>
            В гостевом режиме без облачного аккаунта доступен базовый алгоритм IRONIX. Войдите в аккаунт
            для подключения серверного AI-тренера DeepSeek.
          </small>
        )}

        {error && (
          <div className="alertBox" role="alert">
            {error}
          </div>
        )}

        {hasCloudAuth && (
          <button
            type="button"
            className="primary"
            disabled={busy || !consentChecked}
            onClick={() => onRun(true)}
          >
            <Sparkles size={16} />
            {busy
              ? "Формируем программу…"
              : mode === "initial"
                ? "Сформировать с AI-тренером (DeepSeek)"
                : "Анализ месяца + новый цикл (DeepSeek)"}
          </button>
        )}

        <button
          type="button"
          className={hasCloudAuth ? "secondary" : "primary"}
          disabled={busy}
          onClick={() => onRun(false)}
        >
          {busy ? "Подготавливаем…" : "Использовать базовый алгоритм IRONIX (без AI)"}
        </button>
      </div>
    </Modal>
  )
}

export function MonthlyCycleSection({
  data,
  today,
  hasCloudAuth,
  busy,
  lastFeedback,
  onOpenGenerate,
  onStartRepeatCalibration,
  repeatPlanOption,
}: {
  data: Data
  today: string
  hasCloudAuth: boolean
  busy: boolean
  lastFeedback: string
  onOpenGenerate: (mode: "initial" | "next_cycle") => void
  onStartRepeatCalibration?: (plan: Plan) => void
  repeatPlanOption?: Plan
}) {
  const s = data.settings
  if (!s) return null

  const activeCycle = s.activeCycle
  const cycleHistory = s.cycleHistory ?? (activeCycle ? [activeCycle] : [])
  const cycleReports = s.cycleReports ?? []
  const goals = activeCycle?.goals ?? buildRealisticMonthlyGoals(s.profile, data)

  const liveMetrics = activeCycle
    ? computeCycleFactualMetrics(
        data,
        activeCycle.cycleNumber,
        activeCycle.startDate,
        activeCycle.endDate,
        today,
      )
    : undefined

  const cycleEndingSoon = activeCycle ? today >= activeCycle.endDate : false

  return (
    <section className="panel content stack" aria-label="Месячный цикл и цели">
      <div className="between wrap">
        <div>
          <h2>
            {activeCycle ? `Месячный цикл №${activeCycle.cycleNumber}` : "Цели месяца и цикл"}
          </h2>
          <small>
            {activeCycle
              ? `${dateLabel(activeCycle.startDate)} — ${dateLabel(activeCycle.endDate)} · ${
                  activeCycle.source === "deepseek"
                    ? `AI-тренер (${activeCycle.modelUsed || "DeepSeek"})`
                    : "Алгоритм IRONIX"
                }`
              : "Реалистичный ориентир на 4 недели"}
          </small>
        </div>
        {activeCycle?.planVersion && <span className="badge">План v{activeCycle.planVersion}</span>}
      </div>

      <div className="noticeBox stack" style={{ gap: 6 }}>
        <b>Ориентиры цикла</b>
        <small>
          Посещаемость: <b>{goals.attendanceTargetSessions}</b> из {goals.plannedTotalSessions}{" "}
          плановых тренировок.
        </small>
        <small>{goals.strengthGuidance}</small>
        <small>{goals.focusGuidance}</small>
        <small style={{ opacity: 0.78 }}>{goals.disclaimer}</small>
      </div>

      {activeCycle?.coachSummary && (
        <small>
          <b>Логика плана:</b> {activeCycle.coachSummary}
        </small>
      )}

      {liveMetrics && (
        <div className="numbers">
          <div>
            <strong>{liveMetrics.adherencePct}%</strong>
            <small>
              План ({liveMetrics.completedPlannedSessions}/{liveMetrics.plannedSessions})
            </small>
          </div>
          <div>
            <strong>{liveMetrics.totalWorkouts}</strong>
            <small>Тренировок</small>
          </div>
          <div>
            <strong>{liveMetrics.totalWorkingSets}</strong>
            <small>Раб. подходов</small>
          </div>
        </div>
      )}

      {lastFeedback && (
        <div className="noticeBox" role="status">
          <small>{lastFeedback}</small>
        </div>
      )}

      <div className="stack" style={{ gap: 8 }}>
        {cycleEndingSoon && (
          <small>
            Месячный цикл подошёл к концу. Рекомендуем лёгкое восстановление и повторную калибровку на
            сопоставимых упражнениях перед стартом нового цикла.
          </small>
        )}
        <div className="row wrap" style={{ gap: 8 }}>
          {repeatPlanOption && repeatPlanOption.ids.length > 0 && onStartRepeatCalibration && (
            <button
              type="button"
              className="secondary"
              onClick={() => onStartRepeatCalibration(repeatPlanOption)}
            >
              <RefreshCw size={15} />
              Повторная калибровка
            </button>
          )}
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => onOpenGenerate(activeCycle ? "next_cycle" : "initial")}
          >
            <CalendarCheck size={16} />
            {busy
              ? "Готовим…"
              : activeCycle
                ? "Итоги месяца и новый цикл"
                : hasCloudAuth
                  ? "Сформировать цикл (AI / алгоритм)"
                  : "Запустить цикл"}
          </button>
        </div>
      </div>

      {cycleReports.length > 0 && (
        <div className="stack" style={{ gap: 10, marginTop: 6 }}>
          <h3>Отчёты по завершённым циклам</h3>
          {cycleReports.map((rep) => (
            <details key={rep.id || rep.cycleId} className="technique" open={rep === cycleReports[0]}>
              <summary>
                Цикл №{rep.cycleNumber} · {dateLabel(rep.reportDate)} ·{" "}
                {rep.source === "deepseek"
                  ? `Анализ AI (${rep.modelUsed || "DeepSeek"})`
                  : "Расчёт алгоритма IRONIX"}
              </summary>
              <div className="stack" style={{ gap: 8, marginTop: 8 }}>
                <p>{rep.aiAnalysis.summary}</p>
                <div className="numbers">
                  <div>
                    <strong>{rep.factualMetrics.adherencePct}%</strong>
                    <small>Выполнение</small>
                  </div>
                  <div>
                    <strong>{rep.factualMetrics.totalWorkouts}</strong>
                    <small>Тренировок</small>
                  </div>
                  <div>
                    <strong>
                      {rep.factualMetrics.totalVolumeKg.toLocaleString("ru-RU")} кг
                    </strong>
                    <small>Объём</small>
                  </div>
                </div>

                {rep.factualMetrics.comparableExercises?.length > 0 && (
                  <div className="stack" style={{ gap: 4 }}>
                    <small>
                      <b>Сопоставимые силовые изменения (расчёт по журналу):</b>
                    </small>
                    {rep.factualMetrics.comparableExercises.slice(0, 6).map((c) => (
                      <div key={c.exerciseId + c.stationId + c.loadMode} className="between">
                        <small>{c.exerciseName}</small>
                        <small>
                          {c.startKg} кг × {c.startReps} → <b>{c.endKg} кг × {c.endReps}</b>
                          {c.deltaPct !== null ? ` (${c.deltaPct > 0 ? "+" : ""}${c.deltaPct}%)` : ""}
                        </small>
                      </div>
                    ))}
                  </div>
                )}

                {rep.factualMetrics.insufficientData?.length > 0 && (
                  <div className="noticeBox stack" style={{ gap: 4 }}>
                    <small>
                      <b>Ограничения данных:</b>
                    </small>
                    {rep.factualMetrics.insufficientData.map((item, i) => (
                      <small key={i}>• {item}</small>
                    ))}
                  </div>
                )}

                {rep.aiAnalysis.observations?.length > 0 && (
                  <div className="stack" style={{ gap: 2 }}>
                    <small>
                      <b>Наблюдения:</b>
                    </small>
                    {rep.aiAnalysis.observations.map((t, i) => (
                      <small key={i}>• {t}</small>
                    ))}
                  </div>
                )}

                {rep.aiAnalysis.possibleCauses?.length > 0 && (
                  <div className="stack" style={{ gap: 2 }}>
                    <small>
                      <b>Возможные факторы:</b>
                    </small>
                    {rep.aiAnalysis.possibleCauses.map((t, i) => (
                      <small key={i}>• {t}</small>
                    ))}
                  </div>
                )}

                {rep.aiAnalysis.recommendations?.length > 0 && (
                  <div className="stack" style={{ gap: 2 }}>
                    <small>
                      <b>Рекомендации на следующий цикл:</b>
                    </small>
                    {rep.aiAnalysis.recommendations.map((t, i) => (
                      <small key={i}>• {t}</small>
                    ))}
                  </div>
                )}

                {rep.aiAnalysis.nextCycleFocus && (
                  <small>
                    <b>Фокус следующего цикла:</b> {rep.aiAnalysis.nextCycleFocus}
                  </small>
                )}
              </div>
            </details>
          ))}
        </div>
      )}

      {cycleHistory.length > 1 && (
        <details className="technique">
          <summary>История циклов ({cycleHistory.length})</summary>
          <div className="stack" style={{ gap: 6, marginTop: 8 }}>
            {cycleHistory.map((c) => (
              <div key={c.id || c.cycleNumber} className="between">
                <span>
                  <b>Цикл №{c.cycleNumber}</b>
                  <small style={{ display: "block" }}>
                    {dateLabel(c.startDate)} — {dateLabel(c.endDate)} ·{" "}
                    {c.source === "deepseek" ? "DeepSeek" : "Алгоритм"}
                  </small>
                </span>
                <span className="row" style={{ gap: 4 }}>
                  <small>{c.status === "active" ? "Активный" : "Завершён"}</small>
                  <ChevronRight size={14} />
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
