import { computeLayout, type LayoutOrientation } from './computeLayout'
import { type FamilyTree } from '../model/tree'

export function computeFocusedLayout(
  tree: FamilyTree,
  cardWidth: number,
  orientation: LayoutOrientation,
) {
  const layers = [
    ...new Set(tree.nodes.map(({ metaData }) => metaData.layer)),
  ].sort((a, b) => a - b)
  const displayLayers = new Map(layers.map((layer, index) => [layer, index]))
  const displayTree: FamilyTree = {
    ...tree,
    nodes: tree.nodes.map((person) => ({
      ...person,
      metaData: {
        ...person.metaData,
        layer: displayLayers.get(person.metaData.layer)!,
      },
    })),
  }
  return computeLayout(displayTree, cardWidth, orientation)
}
