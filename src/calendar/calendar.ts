import { isValidPartialDate } from '../model/dates'
import { getDisplayName, type FamilyTree } from '../model/tree'

export interface CalendarEvent {
  type: 'birth' | 'death' | 'marriage'
  date: string
  people: string[]
  deceased: boolean
  key: string
}

export interface CalendarOccurrence {
  event: CalendarEvent
  date: Date
  years: number
  adjusted: boolean
}

function isFullDate(value: string | undefined): value is string {
  return (
    value !== undefined &&
    /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
    isValidPartialDate(value)
  )
}

export function getCalendarEvents(tree: FamilyTree): CalendarEvent[] {
  const events: CalendarEvent[] = []
  const peopleById = new Map(tree.nodes.map((person) => [person.id, person]))

  tree.nodes.forEach((person, index) => {
    const name = getDisplayName(person)
    if (isFullDate(person.data.dateOfBirth)) {
      events.push({
        type: 'birth',
        date: person.data.dateOfBirth,
        people: [name],
        deceased: Boolean(person.data.dateOfDeath),
        key: JSON.stringify(['birth', index, person.id]),
      })
    }
    if (isFullDate(person.data.dateOfDeath)) {
      events.push({
        type: 'death',
        date: person.data.dateOfDeath,
        people: [name],
        deceased: false,
        key: JSON.stringify(['death', index, person.id]),
      })
    }
  })

  tree.edges.forEach((edge, index) => {
    if (edge.type !== 'marriage' || !isFullDate(edge.dateOfMarriage)) return
    const from = peopleById.get(edge.from)
    const to = peopleById.get(edge.to)
    if (!from || !to) return
    events.push({
      type: 'marriage',
      date: edge.dateOfMarriage,
      people: [getDisplayName(from), getDisplayName(to)],
      deceased: false,
      key: JSON.stringify(['marriage', index, edge.from, edge.to]),
    })
  })
  return events
}

function occurrenceInYear(
  event: CalendarEvent,
  year: number,
): CalendarOccurrence | undefined {
  if (!isFullDate(event.date) || !Number.isInteger(year)) return undefined
  const [originalYear, month, day] = event.date.split('-').map(Number) as [
    number,
    number,
    number,
  ]
  if (year < originalYear) return undefined
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const adjusted = month === 2 && day === 29 && !leapYear
  const date = new Date(year, month - 1, adjusted ? 28 : day)
  if (Number.isNaN(date.getTime())) return undefined
  return { event, date, years: year - originalYear, adjusted }
}

export function getMonthOccurrences(
  events: CalendarEvent[],
  year: number,
  month: number,
): CalendarOccurrence[] {
  if (!Number.isInteger(month) || month < 0 || month > 11) return []
  return events
    .map((event) => occurrenceInYear(event, year))
    .filter(
      (occurrence): occurrence is CalendarOccurrence =>
        occurrence !== undefined && occurrence.date.getMonth() === month,
    )
    .sort((a, b) => a.date.getDate() - b.date.getDate())
}

function civilDayNumber(date: Date): number {
  const utc = new Date(0)
  utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate())
  utc.setUTCHours(0, 0, 0, 0)
  return utc.getTime() / 86_400_000
}

export function getDayOffset(date: Date, today: Date): number {
  return civilDayNumber(date) - civilDayNumber(today)
}

export function getRelativeOccurrences(
  events: CalendarEvent[],
  today: Date,
): { upcoming: CalendarOccurrence[]; recent: CalendarOccurrence[] } {
  const upcoming: CalendarOccurrence[] = []
  const recent: CalendarOccurrence[] = []
  const year = today.getFullYear()
  for (const event of events) {
    for (const occurrenceYear of [year - 1, year, year + 1]) {
      const occurrence = occurrenceInYear(event, occurrenceYear)
      if (!occurrence) continue
      const offset = getDayOffset(occurrence.date, today)
      if (offset >= 0 && offset <= 30) upcoming.push(occurrence)
      if (offset >= -14 && offset < 0) recent.push(occurrence)
    }
  }
  upcoming.sort((a, b) => getDayOffset(a.date, b.date))
  recent.sort((a, b) => getDayOffset(b.date, a.date))
  return { upcoming, recent }
}
