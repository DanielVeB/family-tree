import {
  getChildrenOf,
  getCoParentsOf,
  getConnectedParts,
  getParentsOf,
  getPartnersOf,
  getSiblingsOf,
  isSpacerNode,
  type FamilyTree,
  type PersonNode,
} from './tree'

export interface FocusedRelationships {
  parents: PersonNode[]
  partners: PersonNode[]
  children: PersonNode[]
  siblings: PersonNode[]
  coParents: PersonNode[]
}

export interface DirectoryGeneration {
  layer: number
  people: PersonNode[]
}

export interface DirectoryPart {
  generations: DirectoryGeneration[]
}

function orderedPeople(tree: FamilyTree, ids: Iterable<string>): PersonNode[] {
  const included = new Set(ids)
  return tree.nodes
    .filter((node) => included.has(node.id) && !isSpacerNode(node))
    .sort(
      (a, b) =>
        a.metaData.layer - b.metaData.layer ||
        a.metaData.order - b.metaData.order,
    )
}

export function getFocusedRelationships(
  tree: FamilyTree,
  personId: string,
): FocusedRelationships {
  const empty: FocusedRelationships = {
    parents: [],
    partners: [],
    children: [],
    siblings: [],
    coParents: [],
  }
  const person = tree.nodes.find(({ id }) => id === personId)
  if (!person || isSpacerNode(person)) return empty

  const partnerIds = new Set(getPartnersOf(tree, personId))
  return {
    parents: orderedPeople(tree, getParentsOf(tree, personId)),
    partners: orderedPeople(tree, partnerIds),
    children: orderedPeople(tree, getChildrenOf(tree, personId)),
    siblings: orderedPeople(tree, getSiblingsOf(tree, personId)),
    coParents: orderedPeople(
      tree,
      getCoParentsOf(tree, personId).filter((id) => !partnerIds.has(id)),
    ),
  }
}

export function getPeopleDirectory(tree: FamilyTree): DirectoryPart[] {
  return getConnectedParts(tree)
    .map((ids) => {
      const people = orderedPeople(tree, ids)
      const generations: DirectoryGeneration[] = []
      for (const person of people) {
        const layer = person.metaData.layer
        let generation = generations.at(-1)
        if (!generation || generation.layer !== layer) {
          generation = { layer, people: [] }
          generations.push(generation)
        }
        generation.people.push(person)
      }
      return { generations }
    })
    .filter((part) => part.generations.length > 0)
}
