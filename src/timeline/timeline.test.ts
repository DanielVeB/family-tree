import { describe, expect, it } from 'vitest'
import { getTimelineEvents } from './timeline'
import { createEmptyTree, type FamilyTree } from '../model/tree'

const tree: FamilyTree = {
  ...createEmptyTree(),
  nodes: [
    {
      id: 'a',
      data: {
        firstName: 'Anna',
        lastName: 'Testowa',
        dateOfBirth: '1987-01-01',
        dateOfDeath: '2020',
      },
      metaData: { layer: 0, order: 0 },
    },
    {
      id: 'b',
      data: { firstName: 'Jan', dateOfBirth: '1987' },
      metaData: { layer: 0, order: 1 },
    },
    {
      id: 'c',
      data: { firstName: 'Ola', dateOfBirth: '1987-01' },
      metaData: { layer: 0, order: 2 },
    },
    {
      id: 'd',
      data: { firstName: 'Piotr', dateOfBirth: '1986-12-31' },
      metaData: { layer: 0, order: 3 },
    },
    {
      id: 'e',
      data: { firstName: 'Zofia', dateOfBirth: '2021-05' },
      metaData: { layer: 0, order: 0 },
    },
  ],
  edges: [
    { from: 'a', to: 'b', type: 'marriage', dateOfMarriage: '1987' },
    { from: 'c', to: 'd', type: 'marriage', dateOfMarriage: '1987-01-01' },
    { from: 'a', to: 'd', type: 'child' },
  ],
}

describe('getTimelineEvents', () => {
  it('orders all dated events by partial date and keeps source order for ties', () => {
    expect(getTimelineEvents(tree)).toEqual([
      {
        type: 'birth',
        date: '1986-12-31',
        people: ['Piotr'],
      },
      {
        type: 'birth',
        date: '1987',
        people: ['Jan'],
      },
      {
        type: 'marriage',
        date: '1987',
        people: ['Anna Testowa', 'Jan'],
      },
      {
        type: 'birth',
        date: '1987-01',
        people: ['Ola'],
      },
      {
        type: 'birth',
        date: '1987-01-01',
        people: ['Anna Testowa'],
      },
      {
        type: 'marriage',
        date: '1987-01-01',
        people: ['Ola', 'Piotr'],
      },
      {
        type: 'death',
        date: '2020',
        people: ['Anna Testowa'],
      },
      {
        type: 'birth',
        date: '2021-05',
        people: ['Zofia'],
      },
    ])
  })

  it('collects person events before marriage events and keeps equal dates separate', () => {
    const events = getTimelineEvents(tree)
    const sameDateEvents = events.filter(({ date }) => date === '1987-01-01')

    expect(sameDateEvents).toEqual([
      {
        type: 'birth',
        date: '1987-01-01',
        people: ['Anna Testowa'],
      },
      {
        type: 'marriage',
        date: '1987-01-01',
        people: ['Ola', 'Piotr'],
      },
    ])
  })

  it('omits undated people and non-marriage relationships', () => {
    expect(
      getTimelineEvents({
        ...tree,
        nodes: tree.nodes.map((person) => ({
          ...person,
          data: { firstName: person.data.firstName },
        })),
        edges: [{ from: 'a', to: 'b', type: 'child' }],
      }),
    ).toEqual([])
  })

  it('returns an empty list for a tree without recorded dates', () => {
    expect(getTimelineEvents(createEmptyTree())).toEqual([])
  })

  it('omits empty photo lists to preserve photo-free event shapes', () => {
    const treeWithEmptyPhotos: FamilyTree = {
      ...tree,
      nodes: tree.nodes.map((person) => ({
        ...person,
        data: { ...person.data, birthPhotos: [] },
      })),
      edges: tree.edges.map((edge) =>
        edge.type === 'marriage' ? { ...edge, photos: [] } : edge,
      ),
    }

    expect(getTimelineEvents(treeWithEmptyPhotos)).toEqual(
      getTimelineEvents(tree),
    )
  })

  it('includes birth and marriage photos and emits each custom memory once', () => {
    const treeWithPhotosAndMemory: FamilyTree = {
      ...tree,
      nodes: tree.nodes.map((person) =>
        person.id === 'a'
          ? {
              ...person,
              data: {
                ...person.data,
                birthPhotos: ['birth/anna.jpg'],
              },
            }
          : person,
      ),
      edges: [
        {
          from: 'a',
          to: 'b',
          type: 'marriage',
          dateOfMarriage: '1987',
          photos: ['wedding/anna-jan.jpg'],
        },
      ],
      memories: [
        {
          id: 'memory-1',
          title: 'Family visit',
          date: '1987-01-01',
          notes: 'A day together',
          personIds: ['a', 'b', 'a', 'missing-person'],
          photos: ['memories/visit-1.jpg', 'memories/visit-2.jpg'],
        },
      ],
    }

    const events = getTimelineEvents(treeWithPhotosAndMemory)

    expect(
      events.find(
        (event) => event.type === 'birth' && event.people[0] === 'Anna Testowa',
      ),
    ).toMatchObject({
      photos: ['birth/anna.jpg'],
    })
    expect(events.find((event) => event.type === 'marriage')).toMatchObject({
      photos: ['wedding/anna-jan.jpg'],
    })
    expect(events.filter((event) => event.type === 'memory')).toEqual([
      {
        type: 'memory',
        date: '1987-01-01',
        people: ['Anna Testowa', 'Jan'],
        title: 'Family visit',
        notes: 'A day together',
        photos: ['memories/visit-1.jpg', 'memories/visit-2.jpg'],
      },
    ])
  })

  it('keeps memory events stable with other events sharing the same partial date', () => {
    const treeWithMemory: FamilyTree = {
      ...tree,
      memories: [
        {
          id: 'memory-1',
          title: 'Another day',
          date: '1987',
          personIds: ['a', 'b'],
        },
      ],
    }

    expect(
      getTimelineEvents(treeWithMemory)
        .filter((event) => event.date === '1987')
        .map((event) => event.type),
    ).toEqual(['birth', 'marriage', 'memory'])
  })
})
