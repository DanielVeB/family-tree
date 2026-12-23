import { describe, expect, it } from 'vitest'
import { computeFocusedLayout } from './computeFocusedLayout'
import { type FamilyTree } from '../model/tree'

describe('focused layout', () => {
  it('omits empty generations without changing stored positions', () => {
    const tree: FamilyTree = {
      version: 1,
      nodes: [
        {
          id: 'parent',
          data: { firstName: 'Parent' },
          metaData: { layer: 450, order: 0 },
        },
        {
          id: 'child',
          data: { firstName: 'Child' },
          metaData: { layer: 499, order: 0 },
        },
      ],
      edges: [{ from: 'parent', to: 'child', type: 'child' }],
    }
    const before = structuredClone(tree)
    const vertical = computeFocusedLayout(tree, 160, 'vertical')
    const horizontal = computeFocusedLayout(tree, 160, 'horizontal')
    expect(vertical.height).toBeLessThan(600)
    expect(vertical.positions.child!.y).toBeGreaterThan(
      vertical.positions.parent!.y,
    )
    expect(horizontal.width).toBeLessThan(600)
    expect(horizontal.positions.child!.x).toBeGreaterThan(
      horizontal.positions.parent!.x,
    )
    expect(tree).toEqual(before)
  })
})
