import { describe, expect, it } from 'vitest'
import {
  addFirstPerson,
  addSpacerNode,
  addRelative,
  createEmptyTree,
  getDisplayName,
  getSiblingsOf,
  isSpacerNode,
  TreeOperationError,
  TreeSchema,
  updateMarriageDate,
} from './tree'

describe('family tree operations', () => {
  it('creates a first person without mutating the empty tree and trims names', () => {
    const empty = createEmptyTree()
    const tree = addFirstPerson(empty, {
      firstName: '  Anna ',
      lastName: ' Testowa  ',
    })
    expect(empty.nodes).toEqual([])
    expect(tree).toMatchObject({
      version: 2,
      nodes: [
        {
          id: expect.any(String),
          data: { firstName: 'Anna', lastName: 'Testowa' },
          metaData: { layer: 0, order: 0 },
        },
      ],
      edges: [],
    })
    expect(tree.nodes[0]!.id).not.toBe('')
    expect(getDisplayName(tree.nodes[0]!)).toBe('Anna Testowa')
  })

  it('keeps Polish names and omits an empty surname from the display name', () => {
    const tree = addFirstPerson(createEmptyTree(), {
      firstName: 'Łucja',
      lastName: 'Żółć',
    })
    expect(tree.nodes[0]!.data).toEqual({
      firstName: 'Łucja',
      lastName: 'Żółć',
    })
    expect(
      getDisplayName({
        id: 'unknown-surname',
        data: { firstName: 'Jan', lastName: '' },
        metaData: { layer: 0, order: 0 },
      }),
    ).toBe('Jan')
  })

  it.each([
    ['parent', 'child'],
    ['child', 'child'],
    ['sibling', 'sibling'],
    ['partner', 'marriage'],
  ] as const)(
    'adds a %s relative as the correct %s edge',
    (relation, edgeType) => {
      const initial = addFirstPerson(createEmptyTree(), {
        firstName: 'First',
      })
      const result = addRelative(initial, initial.nodes[0]!.id, relation, {
        firstName: 'Second',
      })
      const firstId = initial.nodes[0]!.id
      const secondId = result.nodes[1]!.id
      const from = relation === 'parent' ? secondId : firstId
      const to = relation === 'parent' ? firstId : secondId
      expect(initial.nodes).toHaveLength(1)
      expect(result.edges).toEqual([{ from, to, type: edgeType }])
    },
  )

  it.each([
    ['sibling', 'left', 0],
    ['sibling', 'right', 1],
    ['partner', 'left', 0],
    ['partner', 'right', 1],
  ] as const)(
    'adds a %s on the requested %s side',
    (relation, side, newPersonOrder) => {
      const initial = addFirstPerson(createEmptyTree(), {
        firstName: 'First',
      })
      const selectedId = initial.nodes[0]!.id
      const result = addRelative(
        initial,
        selectedId,
        relation,
        { firstName: 'Second' },
        undefined,
        undefined,
        side,
      )
      const newPerson = result.nodes.find(
        ({ data }) => data.firstName === 'Second',
      )!
      const selectedPerson = result.nodes.find(({ id }) => id === selectedId)!

      expect(newPerson.metaData.order).toBe(newPersonOrder)
      expect(selectedPerson.metaData.order).toBe(1 - newPersonOrder)
    },
  )

  it('adds an empty spacer node on the chosen side and keeps it out of sibling semantics', () => {
    let tree = addFirstPerson(createEmptyTree(), { firstName: 'First' })
    const firstId = tree.nodes[0]!.id
    tree = addRelative(
      tree,
      firstId,
      'sibling',
      { firstName: 'Second' },
      undefined,
      undefined,
      'right',
    )
    const secondId = tree.nodes.find(
      ({ data }) => data.firstName === 'Second',
    )!.id

    const withSpacer = addSpacerNode(tree, firstId, 'right')
    const spacer = withSpacer.nodes.find(isSpacerNode)
    const first = withSpacer.nodes.find(({ id }) => id === firstId)
    const second = withSpacer.nodes.find(({ id }) => id === secondId)
    expect(spacer).toBeDefined()
    expect(spacer?.metaData.layer).toBe(0)
    expect(spacer?.metaData.order).toBeGreaterThan(first?.metaData.order ?? 0)
    expect(spacer?.metaData.order).toBeGreaterThan(second?.metaData.order ?? 0)
    expect(
      withSpacer.edges.some(
        (edge) =>
          edge.type === 'sibling' &&
          ((edge.from === firstId && edge.to === spacer?.id) ||
            (edge.from === spacer?.id && edge.to === firstId)),
      ),
    ).toBe(true)
    expect(getSiblingsOf(withSpacer, firstId)).toEqual([secondId])
  })

  it('inserts a relative without changing the order of another disconnected part', () => {
    let tree = addFirstPerson(createEmptyTree(), { firstName: 'First' })
    tree = addFirstPerson(tree, { firstName: 'Separate' })
    const firstId = tree.nodes[0]!.id
    const separateId = tree.nodes[1]!.id
    const updated = addRelative(
      tree,
      firstId,
      'sibling',
      { firstName: 'New sibling' },
      undefined,
      undefined,
      'left',
    )
    const separate = updated.nodes.find(({ id }) => id === separateId)!
    const first = updated.nodes.find(({ id }) => id === firstId)!
    const sibling = updated.nodes.find(
      ({ data }) => data.firstName === 'New sibling',
    )!

    expect(separate.metaData.order).toBe(0)
    expect(sibling.metaData.order).toBe(0)
    expect(first.metaData.order).toBe(1)
  })

  it('rejects empty or too-long names with typed errors', () => {
    expect(() =>
      addFirstPerson(createEmptyTree(), { firstName: '  ' }),
    ).toThrowError(new TreeOperationError('emptyFirstName'))
    expect(() =>
      addFirstPerson(createEmptyTree(), { firstName: 'a'.repeat(101) }),
    ).toThrowError(new TreeOperationError('nameTooLong'))
    expect(() =>
      addFirstPerson(createEmptyTree(), {
        firstName: 'Valid',
        lastName: 'a'.repeat(101),
      }),
    ).toThrowError(new TreeOperationError('nameTooLong'))
  })

  it('rejects relatives of unknown people', () => {
    const tree = addFirstPerson(createEmptyTree(), { firstName: 'Anna' })
    expect(() =>
      addRelative(tree, 'missing', 'child', { firstName: 'Child' }),
    ).toThrowError(new TreeOperationError('unknownPerson'))
  })

  it('validates optional person detail fields without changing the file version', () => {
    const base = {
      version: 1,
      nodes: [
        {
          id: 'a',
          data: { firstName: 'Anna' },
          metaData: { layer: 0, order: 0 },
        },
      ],
      edges: [],
    }
    expect(TreeSchema.safeParse(base).success).toBe(true)
    for (const data of [
      { firstName: 'Anna', gender: 'other' },
      { firstName: 'Anna', dateOfBirth: '07.03.1948' },
      { firstName: 'Anna', dateOfBirth: '2021-02-30' },
      { firstName: 'Anna', dateOfDeath: 2019 },
    ]) {
      expect(
        TreeSchema.safeParse({
          ...base,
          nodes: [{ ...base.nodes[0], data }],
        }).success,
      ).toBe(false)
    }
    expect(
      TreeSchema.safeParse({
        ...base,
        nodes: [
          {
            ...base.nodes[0],
            data: {
              firstName: 'Anna',
              gender: 'female',
              dateOfBirth: '1948-03-07',
              dateOfDeath: '2019',
              futureField: 'preserved',
            },
          },
        ],
      }).success,
    ).toBe(true)
  })

  it('stores, validates, updates, and clears optional marriage dates', () => {
    const tree = {
      version: 1 as const,
      nodes: [
        {
          id: 'a',
          data: { firstName: 'Anna' },
          metaData: { layer: 0, order: 0 },
        },
        {
          id: 'b',
          data: { firstName: 'Jan' },
          metaData: { layer: 0, order: 1 },
        },
      ],
      edges: [
        {
          from: 'a',
          to: 'b',
          type: 'marriage' as const,
          futureField: 'preserved',
        },
      ],
    }

    expect(
      TreeSchema.safeParse({
        ...tree,
        edges: [{ ...tree.edges[0], dateOfMarriage: '2001-06-23' }],
      }).success,
    ).toBe(true)
    expect(
      TreeSchema.safeParse({
        ...tree,
        edges: [{ ...tree.edges[0], dateOfMarriage: '2001-02-30' }],
      }).success,
    ).toBe(false)
    expect(
      TreeSchema.safeParse({
        ...tree,
        edges: [
          { from: 'a', to: 'b', type: 'sibling', dateOfMarriage: '2001' },
        ],
      }).success,
    ).toBe(false)

    const dated = updateMarriageDate(tree, 'b', 'a', '2001-06-23')
    expect(dated.edges[0]).toEqual({
      from: 'a',
      to: 'b',
      type: 'marriage',
      futureField: 'preserved',
      dateOfMarriage: '2001-06-23',
    })

    expect(updateMarriageDate(dated, 'a', 'b', '2001-06-23')).toBe(dated)
    const cleared = updateMarriageDate(dated, 'a', 'b', undefined)
    expect(cleared.edges[0]).toEqual(tree.edges[0])
    expect(() => updateMarriageDate(tree, 'a', 'b', '2001-02-30')).toThrowError(
      new TreeOperationError('invalidDate'),
    )
    expect(() =>
      updateMarriageDate(tree, 'a', 'missing', undefined),
    ).toThrowError(new TreeOperationError('unknownMarriage'))
  })

  it('stores an optional wedding date when adding a partner', () => {
    const tree = addFirstPerson(createEmptyTree(), { firstName: 'Anna' })
    const updated = addRelative(
      tree,
      tree.nodes[0]!.id,
      'partner',
      { firstName: 'Jan' },
      undefined,
      undefined,
      undefined,
      '2001',
    )
    expect(updated.edges).toEqual([
      {
        from: tree.nodes[0]!.id,
        to: updated.nodes[1]!.id,
        type: 'marriage',
        dateOfMarriage: '2001',
      },
    ])
    expect(() =>
      addRelative(
        tree,
        tree.nodes[0]!.id,
        'partner',
        { firstName: 'Marek' },
        undefined,
        undefined,
        undefined,
        '2001-02-30',
      ),
    ).toThrowError(new TreeOperationError('invalidDate'))
  })

  it('keeps new relatives at stored levels and shifts the part when adding a top parent', () => {
    let tree = addFirstPerson(createEmptyTree(), { firstName: 'Jan' })
    const janId = tree.nodes[0]!.id
    tree = addRelative(tree, janId, 'child', { firstName: 'Celina' })
    const celinaId = tree.nodes[tree.nodes.length - 1]!.id
    tree = addRelative(tree, celinaId, 'partner', { firstName: 'Dariusz' })
    const dariuszId = tree.nodes[tree.nodes.length - 1]!.id
    tree = addRelative(tree, dariuszId, 'parent', { firstName: 'Marek' })
    const marekId = tree.nodes[tree.nodes.length - 1]!.id
    tree = addRelative(tree, dariuszId, 'parent', { firstName: 'Ewa' })
    tree = addRelative(tree, marekId, 'parent', { firstName: 'Stefan' })

    const layerByName = Object.fromEntries(
      tree.nodes.map((person) => [
        person.data.firstName,
        person.metaData.layer,
      ]),
    )
    expect(layerByName).toEqual({
      Jan: 1,
      Celina: 2,
      Dariusz: 2,
      Marek: 1,
      Ewa: 1,
      Stefan: 0,
    })
    expect(
      tree.nodes
        .filter((person) => person.metaData.layer === 1)
        .map((person) => person.metaData.order)
        .sort((a, b) => a - b),
    ).toEqual([0, 1, 2])
  })
})

describe('tree schema', () => {
  const validTree = {
    version: 1,
    title: 'preserved',
    nodes: [
      {
        id: 'a',
        data: { firstName: 'Anna', extra: 'preserved' },
        metaData: { layer: 0, order: 0 },
      },
      {
        id: 'b',
        data: { firstName: 'Jan' },
        metaData: { layer: 0, order: 1 },
      },
    ],
    edges: [],
  }

  it('preserves unknown top-level and person data fields', () => {
    const parsed = TreeSchema.parse(validTree)
    expect(parsed.title).toBe('preserved')
    expect(parsed.nodes[0]!.data.extra).toBe('preserved')
  })

  it.each([
    {
      ...validTree,
      nodes: [...validTree.nodes, validTree.nodes[0]],
    },
    {
      ...validTree,
      edges: [{ from: 'a', to: 'a', type: 'sibling' }],
    },
    {
      ...validTree,
      edges: [{ from: 'a', to: 'missing', type: 'child' }],
    },
    {
      ...validTree,
      edges: [
        { from: 'a', to: 'b', type: 'sibling' },
        { from: 'b', to: 'a', type: 'sibling' },
      ],
    },
    {
      ...validTree,
      edges: [
        { from: 'a', to: 'b', type: 'child' },
        { from: 'b', to: 'a', type: 'child' },
      ],
    },
    {
      ...validTree,
      edges: [{ from: 'a', to: 'b', type: 'unknown' }],
    },
    {
      ...validTree,
      nodes: [
        {
          id: 'a',
          data: { firstName: '  ' },
          metaData: { layer: 0, order: 0 },
        },
      ],
    },
    {
      ...validTree,
      nodes: [
        {
          id: 'a',
          data: { firstName: 'Anna' },
          metaData: { order: 0 },
        },
      ],
    },
    {
      ...validTree,
      nodes: [
        {
          id: 'a',
          data: { firstName: 'Anna' },
          metaData: { layer: -1, order: 0 },
        },
      ],
    },
    {
      ...validTree,
      nodes: [
        {
          id: 'a',
          data: { firstName: 'Anna' },
          metaData: { layer: 0, order: 0.5 },
        },
      ],
    },
    {
      ...validTree,
      version: 3,
    },
    {
      ...validTree,
      nodes: [
        {
          id: 'a',
          data: { firstName: 42 },
          metaData: { layer: 0, order: 0 },
        },
      ],
    },
  ])('rejects invalid graph data', (invalidTree) => {
    expect(TreeSchema.safeParse(invalidTree).success).toBe(false)
  })
})
