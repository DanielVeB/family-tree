import { describe, expect, it } from 'vitest'
import type { FamilyTree, PersonNode } from '../model/tree'
import {
  getCalendarEvents,
  getDayOffset,
  getMonthOccurrences,
  getRelativeOccurrences,
  type CalendarEvent,
} from './calendar'

function person(id: string, data: PersonNode['data']): PersonNode {
  return { id, data, metaData: { layer: 0, order: 0 } }
}

function event(date: string, key = date): CalendarEvent {
  return { type: 'birth', date, people: ['Anna Testowa'], deceased: false, key }
}

function dateParts(date: Date): number[] {
  return [date.getFullYear(), date.getMonth(), date.getDate()]
}

describe('getCalendarEvents', () => {
  it('creates distinct events in tree order with display names and stable keys', () => {
    const tree: FamilyTree = {
      version: 1,
      nodes: [
        person('a', {
          firstName: 'Anna',
          lastName: 'Testowa',
          dateOfBirth: '1980-03-10',
          dateOfDeath: '2020-03-10',
        }),
        person('b', {
          firstName: 'Jan',
          dateOfBirth: '1980-03-10',
          dateOfDeath: '2021',
        }),
        person('c', { firstName: 'Jan', dateOfBirth: '1980-03-10' }),
      ],
      edges: [
        { type: 'marriage', from: 'a', to: 'b', dateOfMarriage: '2000-03-10' },
        { type: 'marriage', from: 'a', to: 'c', dateOfMarriage: '2000-03-10' },
        { type: 'child', from: 'a', to: 'c' },
      ],
    }
    const snapshot = structuredClone(tree)
    const events = getCalendarEvents(tree)
    expect(
      events.map(({ type, date, people, deceased }) => ({
        type,
        date,
        people,
        deceased,
      })),
    ).toEqual([
      {
        type: 'birth',
        date: '1980-03-10',
        people: ['Anna Testowa'],
        deceased: true,
      },
      {
        type: 'death',
        date: '2020-03-10',
        people: ['Anna Testowa'],
        deceased: false,
      },
      { type: 'birth', date: '1980-03-10', people: ['Jan'], deceased: true },
      { type: 'birth', date: '1980-03-10', people: ['Jan'], deceased: false },
      {
        type: 'marriage',
        date: '2000-03-10',
        people: ['Anna Testowa', 'Jan'],
        deceased: false,
      },
      {
        type: 'marriage',
        date: '2000-03-10',
        people: ['Anna Testowa', 'Jan'],
        deceased: false,
      },
    ])
    expect(new Set(events.map(({ key }) => key)).size).toBe(events.length)
    expect(getCalendarEvents(tree)).toEqual(events)
    expect(tree).toEqual(snapshot)
  })

  it('omits missing, partial and invalid dates, and marriage edges without both people', () => {
    const tree: FamilyTree = {
      version: 1,
      nodes: [
        person('a', {
          firstName: 'Ala',
          dateOfBirth: '2001',
          dateOfDeath: '2002-02',
        }),
        person('b', {
          firstName: 'Ola',
          dateOfBirth: '2001-02-29',
          dateOfDeath: '2000-02-30',
        }),
        person('c', { firstName: 'Jan', dateOfBirth: '2000-02-29' }),
      ],
      edges: [
        { type: 'marriage', from: 'a', to: 'b', dateOfMarriage: '2001-03' },
        { type: 'marriage', from: 'a', to: 'b', dateOfMarriage: '2001-13-01' },
        {
          type: 'marriage',
          from: 'a',
          to: 'missing',
          dateOfMarriage: '2001-03-01',
        },
      ],
    }
    expect(getCalendarEvents(tree)).toMatchObject([
      { type: 'birth', date: '2000-02-29', people: ['Jan'], deceased: false },
    ])
    expect(getCalendarEvents({ version: 1, nodes: [], edges: [] })).toEqual([])
  })
})

describe('getMonthOccurrences', () => {
  it('sorts by day with input order for ties, includes original year, and excludes earlier years', () => {
    const events = [
      event('2025-03-15', 'first'),
      event('2000-03-02'),
      event('2020-03-15', 'second'),
      event('2000-04-01'),
    ]
    const snapshot = structuredClone(events)
    expect(
      getMonthOccurrences(events, 2025, 2).map(({ event, years }) => [
        event.key,
        years,
      ]),
    ).toEqual([
      ['2000-03-02', 25],
      ['first', 0],
      ['second', 5],
    ])
    expect(
      getMonthOccurrences(events, 2024, 2).map(({ event }) => event.key),
    ).toEqual(['2000-03-02', 'second'])
    expect(events).toEqual(snapshot)
  })

  it.each([
    [2020, 29, false, 0],
    [2021, 28, true, 1],
    [2024, 29, false, 4],
    [2100, 28, true, 80],
    [2400, 29, false, 380],
  ])('observes leap day in %i', (year, day, adjusted, years) => {
    const [occurrence] = getMonthOccurrences([event('2020-02-29')], year, 1)
    expect(occurrence).toMatchObject({ years, adjusted })
    expect(dateParts(occurrence!.date)).toEqual([year, 1, day])
  })

  it('skips invalid dates and invalid month or year arguments', () => {
    const events = [
      '2020',
      '2020-01',
      '2021-02-29',
      '2020-00-01',
      '0999-01-01',
      '2020-1-01',
      '2020-01-01T00:00:00',
    ].map((value) => event(value))
    expect(getMonthOccurrences(events, 2025, 0)).toEqual([])
    expect(getMonthOccurrences([event('2020-01-01')], 2025, -1)).toEqual([])
    expect(getMonthOccurrences([event('2020-01-01')], 2025, 12)).toEqual([])
    expect(getMonthOccurrences([event('2020-01-01')], 2025, 0.5)).toEqual([])
    expect(getMonthOccurrences([event('2020-01-01')], NaN, 0)).toEqual([])
  })
})

describe('getRelativeOccurrences', () => {
  it('includes exact window boundaries, sorts each direction and preserves tie order', () => {
    const events = [
      event('2000-01-30', 'plus30'),
      event('2000-01-31', 'plus31'),
      event('2000-12-17', 'minus14'),
      event('2000-12-16', 'minus15'),
      event('2000-12-31', 'today-first'),
      event('1999-12-31', 'today-second'),
      event('2000-12-30', 'minus1'),
      event('2000-01-01', 'plus1'),
    ]
    const { upcoming, recent } = getRelativeOccurrences(
      events,
      new Date(2024, 11, 31, 23, 45),
    )
    expect(upcoming.map(({ event }) => event.key)).toEqual([
      'today-first',
      'today-second',
      'plus1',
      'plus30',
    ])
    expect(recent.map(({ event }) => event.key)).toEqual(['minus1', 'minus14'])
    expect(upcoming.map(({ years }) => years)).toEqual([24, 25, 25, 25])
  })

  it('does not show an occurrence before its original year, even across New Year', () => {
    const { upcoming, recent } = getRelativeOccurrences(
      [event('2025-01-01'), event('2025-12-31'), event('2026-01-01')],
      new Date(2024, 11, 31),
    )
    expect(upcoming.map(({ event, years }) => [event.date, years])).toEqual([
      ['2025-01-01', 0],
    ])
    expect(recent).toEqual([])
  })

  it('places an adjusted leap day in the correct relative window', () => {
    const { upcoming, recent } = getRelativeOccurrences(
      [event('2020-02-29')],
      new Date(2023, 1, 28),
    )
    expect(upcoming).toHaveLength(1)
    expect(upcoming[0]).toMatchObject({ adjusted: true, years: 3 })
    expect(dateParts(upcoming[0]!.date)).toEqual([2023, 1, 28])
    expect(recent).toEqual([])
  })

  it('finds recent events across New Year and uses calendar-day windows across DST', () => {
    const newYear = getRelativeOccurrences(
      [event('2000-12-31'), event('2000-12-18'), event('2000-12-17')],
      new Date(2025, 0, 1),
    )
    expect(newYear.recent.map(({ event }) => event.date)).toEqual([
      '2000-12-31',
      '2000-12-18',
    ])
    const spring = getRelativeOccurrences(
      [event('2000-03-08'), event('2000-03-11'), event('2000-04-09')],
      new Date(2024, 2, 10, 23),
    )
    expect(spring.recent.map(({ event }) => event.date)).toEqual(['2000-03-08'])
    expect(spring.upcoming.map(({ event }) => event.date)).toEqual([
      '2000-03-11',
      '2000-04-09',
    ])
  })
})

describe('getDayOffset', () => {
  it('uses local calendar days rather than elapsed hours across DST and different times', () => {
    expect(
      getDayOffset(new Date(2024, 2, 11, 0, 1), new Date(2024, 2, 9, 23, 59)),
    ).toBe(2)
    expect(
      getDayOffset(new Date(2024, 10, 4, 0, 1), new Date(2024, 10, 2, 23, 59)),
    ).toBe(2)
    expect(
      getDayOffset(new Date(2024, 2, 9, 23, 59), new Date(2024, 2, 11, 0, 1)),
    ).toBe(-2)
    expect(
      getDayOffset(new Date(2024, 0, 1, 23), new Date(2024, 0, 1, 1)),
    ).toBe(0)
    expect(getDayOffset(new Date(2024, 0, 1), new Date(2023, 11, 31))).toBe(1)
  })
})
