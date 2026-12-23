import { describe, expect, it } from 'vitest'
import {
  getFocusedRelationships,
  getFocusedTree,
  getPeopleDirectory,
} from './focusedView'
import type { FamilyTree, PersonNode, TreeEdge } from './tree'

function person(
  id: string,
  layer: number,
  order: number,
  isSpacer = false,
): PersonNode {
  return {
    id,
    data: { firstName: id, ...(isSpacer ? { isSpacer: true } : {}) },
    metaData: { layer, order },
  }
}

function edge(from: string, to: string, type: TreeEdge['type']): TreeEdge {
  return { from, to, type }
}

function ids(people: PersonNode[]): string[] {
  return people.map(({ id }) => id)
}

describe('focused family projection', () => {
  it('keeps only the focused person and their parents, siblings, partners, and children', () => {
    const tree: FamilyTree = {
      version: 1,
      nodes: [
        person('parent', 0, 0),
        person('focus', 1, 0),
        person('sibling', 1, 1),
        person('partner', 1, 2),
        person('siblings-partner', 1, 3),
        person('child', 2, 0),
        person('siblings-child', 2, 1),
        person('coparent', 1, 4),
        person('disconnected', 0, 0),
      ],
      edges: [
        edge('parent', 'focus', 'child'),
        edge('parent', 'sibling', 'child'),
        edge('focus', 'partner', 'marriage'),
        edge('sibling', 'siblings-partner', 'marriage'),
        edge('sibling', 'siblings-child', 'child'),
        edge('focus', 'child', 'child'),
        edge('partner', 'child', 'child'),
        edge('coparent', 'child', 'child'),
      ],
    }
    const before = structuredClone(tree)
    const result = getFocusedTree(tree, 'focus')
    expect(ids(result.nodes)).toEqual([
      'parent',
      'focus',
      'sibling',
      'partner',
      'child',
    ])
    expect(result.edges).toEqual([
      tree.edges[0],
      tree.edges[1],
      tree.edges[2],
      tree.edges[5],
      tree.edges[6],
    ])
    expect(getFocusedTree(tree, 'sibling').nodes.map(({ id }) => id)).toEqual([
      'parent',
      'focus',
      'sibling',
      'siblings-partner',
      'siblings-child',
    ])
    expect(getFocusedTree(tree, 'missing').nodes).toEqual([])
    expect(tree).toEqual(before)
  })

  it('groups relationships without inventing partnerships or duplicating people', () => {
    const nodes = [
      person('focus', 1, 3),
      person('parent-b', 0, 1),
      person('parent-a', 0, 0),
      person('partner-b', 1, 5),
      person('partner-a', 1, 1),
      person('co-parent', 1, 2),
      person('child-b', 2, 1),
      person('child-a', 2, 0),
      person('sibling-inferred', 1, 0),
      person('sibling-explicit', 1, 4),
      person('spacer', 1, 6, true),
    ]
    const tree: FamilyTree = {
      version: 1,
      nodes,
      edges: [
        edge('parent-b', 'focus', 'child'),
        edge('parent-a', 'focus', 'child'),
        edge('parent-a', 'sibling-inferred', 'child'),
        edge('parent-b', 'sibling-inferred', 'child'),
        edge('focus', 'sibling-inferred', 'sibling'),
        edge('sibling-explicit', 'focus', 'sibling'),
        edge('focus', 'spacer', 'sibling'),
        edge('focus', 'spacer', 'marriage'),
        edge('focus', 'spacer', 'child'),
        edge('spacer', 'focus', 'child'),
        edge('focus', 'partner-b', 'marriage'),
        edge('partner-a', 'focus', 'marriage'),
        edge('focus', 'partner-a', 'marriage'),
        edge('focus', 'child-b', 'child'),
        edge('focus', 'child-a', 'child'),
        edge('focus', 'child-a', 'child'),
        edge('partner-a', 'child-a', 'child'),
        edge('co-parent', 'child-a', 'child'),
        edge('co-parent', 'child-b', 'child'),
        edge('spacer', 'child-b', 'child'),
        edge('focus', 'sibling-explicit', 'marriage'),
      ],
    }
    const before = structuredClone(tree)
    const relationships = getFocusedRelationships(tree, 'focus')

    expect(ids(relationships.parents)).toEqual(['parent-a', 'parent-b'])
    expect(ids(relationships.partners)).toEqual([
      'partner-a',
      'sibling-explicit',
      'partner-b',
    ])
    expect(ids(relationships.children)).toEqual(['child-a', 'child-b'])
    expect(ids(relationships.siblings)).toEqual([
      'sibling-inferred',
      'sibling-explicit',
    ])
    expect(ids(relationships.coParents)).toEqual(['co-parent'])
    expect(relationships.parents[0]).toBe(nodes[2])
    expect(tree).toEqual(before)
  })

  it('uses tree order to break ties in relationship positions', () => {
    const tree: FamilyTree = {
      version: 1,
      nodes: [
        person('focus', 0, 0),
        person('first', 0, 1),
        person('second', 0, 1),
      ],
      edges: [
        edge('focus', 'second', 'marriage'),
        edge('focus', 'first', 'marriage'),
      ],
    }

    expect(ids(getFocusedRelationships(tree, 'focus').partners)).toEqual([
      'first',
      'second',
    ])
  })

  it('returns empty groups for an absent or spacer focus', () => {
    const tree: FamilyTree = {
      version: 1,
      nodes: [person('spacer', 0, 0, true), person('real', 0, 1)],
      edges: [edge('spacer', 'real', 'sibling')],
    }
    const empty = {
      parents: [],
      partners: [],
      children: [],
      siblings: [],
      coParents: [],
    }
    expect(getFocusedRelationships(tree, 'missing')).toEqual(empty)
    expect(getFocusedRelationships(tree, 'spacer')).toEqual(empty)
  })

  it('groups components through spacers and orders parts, layers, and stable ties', () => {
    const nodes = [
      person('bridge', 0, 0, true),
      person('other-first', 2, 1),
      person('first-a', 1, 2),
      person('first-b', 1, 2),
      person('first-earlier', 0, 5),
      person('first-later', 1, 3),
      person('other-earlier', 0, 0),
      person('spacer-only', 0, 0, true),
    ]
    const tree: FamilyTree = {
      version: 1,
      nodes,
      edges: [
        edge('bridge', 'first-a', 'sibling'),
        edge('bridge', 'first-b', 'sibling'),
        edge('first-earlier', 'first-a', 'child'),
        edge('first-a', 'first-later', 'sibling'),
        edge('other-earlier', 'other-first', 'child'),
      ],
    }
    const before = structuredClone(tree)
    const directory = getPeopleDirectory(tree)

    expect(
      directory.map((part) =>
        part.generations.map(({ layer, people }) => ({
          layer,
          people: ids(people),
        })),
      ),
    ).toEqual([
      [
        { layer: 0, people: ['first-earlier'] },
        { layer: 1, people: ['first-a', 'first-b', 'first-later'] },
      ],
      [
        { layer: 0, people: ['other-earlier'] },
        { layer: 2, people: ['other-first'] },
      ],
    ])
    expect(getPeopleDirectory(tree)).toEqual(directory)
    expect(tree).toEqual(before)
    expect(getPeopleDirectory({ version: 1, nodes: [], edges: [] })).toEqual([])
  })
})
