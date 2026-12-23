import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { FamilyTree } from '../model/tree'
import {
  getCalendarEvents,
  getDayOffset,
  getMonthOccurrences,
  getRelativeOccurrences,
  type CalendarOccurrence,
} from './calendar'

interface CalendarDialogProps {
  tree: FamilyTree
  onClose: () => void
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export default function CalendarDialog({ tree, onClose }: CalendarDialogProps) {
  const { t, i18n } = useTranslation()
  const [today, setToday] = useState(() => new Date())
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [selected, setSelected] = useState<Date | null>(() => new Date())
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const previousFocus = useRef(
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  )
  const events = useMemo(() => getCalendarEvents(tree), [tree])
  const occurrences = useMemo(
    () => getMonthOccurrences(events, month.getFullYear(), month.getMonth()),
    [events, month],
  )
  const relative = useMemo(
    () => getRelativeOccurrences(events, today),
    [events, today],
  )
  const locale = i18n.resolvedLanguage ?? i18n.language
  const fullDate = (date: Date) =>
    new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date)

  useEffect(() => {
    const previous = previousFocus.current
    titleRef.current?.focus()
    return () => previous?.focus()
  }, [])

  useEffect(() => {
    let timer: number
    function refresh() {
      window.clearTimeout(timer)
      const now = new Date()
      setToday(now)
      const midnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      )
      timer = window.setTimeout(refresh, midnight.getTime() - now.getTime())
    }
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') refresh()
    }
    refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Tab') {
      const buttons = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )
      if (!buttons?.length) {
        event.preventDefault()
        return
      }
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === titleRef.current ||
          !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault()
        last?.focus()
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault()
        first?.focus()
      }
    }
  }

  function changeMonth(delta: number) {
    setMonth(
      (current) =>
        new Date(current.getFullYear(), current.getMonth() + delta, 1),
    )
    setSelected(null)
  }

  function renderOccurrence(
    occurrence: CalendarOccurrence,
    showOffset: boolean,
  ) {
    const { event, date, years, adjusted } = occurrence
    const description =
      years === 0
        ? event.type === 'marriage'
          ? t('timeline.event.marriage', {
              first: event.people[0],
              second: event.people[1],
            })
          : t(`timeline.event.${event.type}`, { name: event.people[0] })
        : event.type === 'marriage'
          ? t('calendar.event.marriage', {
              first: event.people[0],
              second: event.people[1],
            })
          : t(
              event.type === 'birth' && event.deceased
                ? 'calendar.event.birthRemembrance'
                : `calendar.event.${event.type}`,
              { name: event.people[0] },
            )
    const [year, originalMonth, day] = event.date.split('-').map(Number)
    const original = new Date(year!, originalMonth! - 1, day!)
    const offset = getDayOffset(date, today)
    const relativeLabel =
      offset === 0
        ? t('calendar.today')
        : offset > 0
          ? t('calendar.inDays', { count: offset })
          : t('calendar.daysAgo', { count: -offset })
    return (
      <li
        key={`${event.key}-${date.getFullYear()}`}
        className="calendar-dialog__event"
      >
        <p>{description}</p>
        <p className="calendar-dialog__event-details">
          <time dateTime={event.date}>
            {t('calendar.originalDate', { date: fullDate(original) })}
          </time>
          {years > 0 && (
            <>
              {' '}
              ·{' '}
              {t(
                event.type === 'birth' && !event.deceased
                  ? 'calendar.age'
                  : 'calendar.anniversary',
                {
                  count: years,
                  formattedCount: new Intl.NumberFormat(locale).format(years),
                },
              )}
            </>
          )}
        </p>
        {showOffset && (
          <p className="calendar-dialog__event-details">
            {fullDate(date)} · {relativeLabel}
          </p>
        )}
        {adjusted && (
          <p className="calendar-dialog__event-details">
            {t('calendar.adjusted', { date: fullDate(original) })}
          </p>
        )}
      </li>
    )
  }

  const selectedOccurrences = selected
    ? occurrences.filter((occurrence) => sameDay(occurrence.date, selected))
    : []
  const startOffset = (month.getDay() + 6) % 7
  const daysInMonth = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate()
  const weekdays = Array.from(
    { length: 7 },
    (_, index) => new Date(2024, 0, index + 1),
  )

  return (
    <div className="dialog-backdrop calendar-backdrop">
      <div
        ref={dialogRef}
        className="panel calendar-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-title"
        onKeyDown={handleKeyDown}
      >
        <div className="calendar-dialog__header">
          <h2 id="calendar-title" ref={titleRef} tabIndex={-1}>
            {t('calendar.title')}
          </h2>
          <button
            type="button"
            className="icon-pill"
            aria-label={t('close')}
            onClick={onClose}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className="calendar-dialog__navigation">
          <button
            type="button"
            className="icon-pill"
            aria-label={t('calendar.previousMonth')}
            onClick={() => changeMonth(-1)}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <h3 aria-live="polite">
            {new Intl.DateTimeFormat(locale, {
              month: 'long',
              year: 'numeric',
            }).format(month)}
          </h3>
          <button
            type="button"
            className="icon-pill"
            aria-label={t('calendar.nextMonth')}
            onClick={() => changeMonth(1)}
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>
        <div
          className="calendar-dialog__grid"
          role="group"
          aria-label={t('calendar.monthDays')}
        >
          {weekdays.map((date) => (
            <span
              className="calendar-dialog__weekday"
              key={date.getDate()}
              title={new Intl.DateTimeFormat(locale, {
                weekday: 'long',
              }).format(date)}
            >
              {new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(
                date,
              )}
            </span>
          ))}
          {Array.from({ length: startOffset }, (_, index) => (
            <span key={`empty-${index}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, index) => {
            const date = new Date(
              month.getFullYear(),
              month.getMonth(),
              index + 1,
            )
            const hasEvents = occurrences.some((occurrence) =>
              sameDay(occurrence.date, date),
            )
            return (
              <button
                type="button"
                key={index}
                className={`calendar-dialog__day${hasEvents ? ' calendar-dialog__day--events' : ''}`}
                aria-label={
                  hasEvents
                    ? t('calendar.dayWithEvents', { date: fullDate(date) })
                    : fullDate(date)
                }
                aria-pressed={selected ? sameDay(selected, date) : false}
                aria-current={sameDay(today, date) ? 'date' : undefined}
                onClick={() => setSelected(date)}
              >
                {new Intl.NumberFormat(locale).format(index + 1)}
              </button>
            )
          })}
        </div>
        <section className="calendar-dialog__section" aria-live="polite">
          <h3>
            {selected
              ? t('calendar.selectedDay', { date: fullDate(selected) })
              : t('calendar.selectDay')}
          </h3>
          {selected &&
            (selectedOccurrences.length ? (
              <ul>
                {selectedOccurrences.map((occurrence) =>
                  renderOccurrence(occurrence, false),
                )}
              </ul>
            ) : (
              <p>{t('calendar.noDayEvents')}</p>
            ))}
        </section>
        <section className="calendar-dialog__section">
          <h3>{t('calendar.upcoming')}</h3>
          {relative.upcoming.length ? (
            <ul>
              {relative.upcoming.map((occurrence) =>
                renderOccurrence(occurrence, true),
              )}
            </ul>
          ) : (
            <p>{t('calendar.noUpcoming')}</p>
          )}
        </section>
        <section className="calendar-dialog__section">
          <h3>{t('calendar.recent')}</h3>
          {relative.recent.length ? (
            <ul>
              {relative.recent.map((occurrence) =>
                renderOccurrence(occurrence, true),
              )}
            </ul>
          ) : (
            <p>{t('calendar.noRecent')}</p>
          )}
        </section>
      </div>
    </div>
  )
}
