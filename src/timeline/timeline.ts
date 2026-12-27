import { getDisplayName, type FamilyTree } from '../model/tree'

export type TimelineEventType = 'birth' | 'death' | 'marriage' | 'memory'

export interface TimelineEvent {
  type: TimelineEventType
  date: string
  people: string[]
  title?: string
  notes?: string
  photos?: string[]
}

interface TimelineMemory {
  id: string
  title: string
  date: string
  notes?: string
  personIds: string[]
  photos?: string[]
}

function getPhotoPaths(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const paths = value.filter(
    (path): path is string => typeof path === 'string' && path.length > 0,
  )
  return paths.length > 0 ? paths : undefined
}

function isTimelineMemory(value: unknown): value is TimelineMemory {
  if (typeof value !== 'object' || value === null) return false
  const memory = value as Record<string, unknown>
  return (
    typeof memory.id === 'string' &&
    typeof memory.title === 'string' &&
    typeof memory.date === 'string' &&
    Array.isArray(memory.personIds) &&
    memory.personIds.every((id) => typeof id === 'string')
  )
}

function comparePartialDates(left: string, right: string): number {
  const leftParts = left.split('-').map(Number)
  const rightParts = right.split('-').map(Number)

  for (let index = 0; index < 3; index += 1) {
    const difference = (leftParts[index] ?? -1) - (rightParts[index] ?? -1)
    if (difference !== 0) return difference
  }
  return 0
}

export function getTimelineEvents(tree: FamilyTree): TimelineEvent[] {
  const orderedEvents: Array<{ event: TimelineEvent; order: number }> = []
  const personNames = new Map(
    tree.nodes.map((person) => [person.id, getDisplayName(person)]),
  )

  tree.nodes.forEach((person) => {
    if (person.data.dateOfBirth) {
      const photos = getPhotoPaths(person.data.birthPhotos)
      orderedEvents.push({
        event: {
          type: 'birth',
          date: person.data.dateOfBirth,
          people: [getDisplayName(person)],
          ...(photos ? { photos } : {}),
        },
        order: orderedEvents.length,
      })
    }
    if (person.data.dateOfDeath) {
      orderedEvents.push({
        event: {
          type: 'death',
          date: person.data.dateOfDeath,
          people: [getDisplayName(person)],
        },
        order: orderedEvents.length,
      })
    }
  })

  tree.edges.forEach((edge) => {
    if (edge.type !== 'marriage' || !edge.dateOfMarriage) return
    const firstPartner = personNames.get(edge.from)
    const secondPartner = personNames.get(edge.to)
    if (!firstPartner || !secondPartner) return
    const photos = getPhotoPaths(edge.photos)

    orderedEvents.push({
      event: {
        type: 'marriage',
        date: edge.dateOfMarriage,
        people: [firstPartner, secondPartner],
        ...(photos ? { photos } : {}),
      },
      order: orderedEvents.length,
    })
  })

  const memories = tree.memories
  if (Array.isArray(memories)) {
    memories.forEach((value: unknown) => {
      if (!isTimelineMemory(value)) return
      const photos = getPhotoPaths(value.photos)
      const people = [...new Set(value.personIds)]
        .map((personId) => personNames.get(personId))
        .filter((name): name is string => name !== undefined)

      orderedEvents.push({
        event: {
          type: 'memory',
          date: value.date,
          people,
          title: value.title,
          ...(typeof value.notes === 'string' && value.notes.length > 0
            ? { notes: value.notes }
            : {}),
          ...(photos ? { photos } : {}),
        },
        order: orderedEvents.length,
      })
    })
  }

  return orderedEvents
    .sort(
      (left, right) =>
        comparePartialDates(left.event.date, right.event.date) ||
        left.order - right.order,
    )
    .map(({ event }) => event)
}
