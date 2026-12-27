import { describe, expect, it } from 'vitest'
import {
  getTimelineCollageLayout,
  getTimelinePhotoPlacement,
  type PhotoDimensions,
} from './timelineCollage'

const portrait = (width: number, height: number): PhotoDimensions => ({
  width,
  height,
})

const landscape = (width: number, height: number): PhotoDimensions => ({
  width,
  height,
})

describe('timeline photo collage layout', () => {
  it('hides no photos at the caller and keeps a single photo in one tile', () => {
    const layout = getTimelineCollageLayout([landscape(1600, 900)])
    expect(layout.kind).toBe('single')
    expect(layout.singlePortrait).toBe(false)
  })

  it('uses the full-image treatment for a single portrait or square photo', () => {
    expect(getTimelineCollageLayout([portrait(900, 1600)]).singlePortrait).toBe(
      true,
    )
    expect(
      getTimelineCollageLayout([portrait(1000, 1000)]).singlePortrait,
    ).toBe(true)
    expect(getTimelineCollageLayout([undefined]).singlePortrait).toBe(false)
  })

  it('sizes two columns in proportion to their actual aspect ratios', () => {
    const layout = getTimelineCollageLayout([
      portrait(900, 1600),
      landscape(1600, 900),
    ])
    expect(layout.kind).toBe('pair')
    expect(layout.columnWeights).toEqual([0.5625, 1600 / 900])
  })

  it('uses three portrait columns sized from their dimensions', () => {
    const layout = getTimelineCollageLayout([
      portrait(800, 1200),
      portrait(900, 1600),
      portrait(700, 1000),
    ])
    expect(layout.kind).toBe('three-portraits')
    expect(layout.columnWeights).toEqual([800 / 1200, 900 / 1600, 0.7])
  })

  it('places the first landscape large on the left and stacks the others', () => {
    const layout = getTimelineCollageLayout([
      landscape(2000, 1000),
      landscape(1500, 1000),
      landscape(2500, 1000),
    ])
    expect(layout.kind).toBe('three-landscapes')
    expect(layout.columnWeights).toEqual([2, 1])
    expect(getTimelinePhotoPlacement(0, layout)).toEqual({
      gridColumn: '1',
      gridRow: '1 / span 2',
    })
    expect(getTimelinePhotoPlacement(1, layout)).toEqual({
      gridColumn: '2',
      gridRow: '1',
    })
    expect(getTimelinePhotoPlacement(2, layout)).toEqual({
      gridColumn: '2',
      gridRow: '2',
    })
  })

  it('keeps a leading portrait full height beside two stacked landscapes', () => {
    const layout = getTimelineCollageLayout([
      portrait(800, 1200),
      landscape(1800, 1000),
      landscape(2200, 1000),
    ])
    expect(layout.kind).toBe('two-landscapes-one-portrait')
    expect(layout.portraitIndex).toBe(0)
    expect(layout.columnWeights[0]).toBeCloseTo(800 / 1200)
    expect(layout.columnWeights[1]).toBeCloseTo((1.8 + 2.2) / 4)
    expect(getTimelinePhotoPlacement(0, layout).gridRow).toBe('1 / span 2')
    expect(getTimelinePhotoPlacement(1, layout)).toEqual({
      gridColumn: '2',
      gridRow: '1',
    })
  })

  it('puts a trailing square-as-portrait on the right without reordering landscapes', () => {
    const layout = getTimelineCollageLayout([
      landscape(1800, 1000),
      landscape(2200, 1000),
      portrait(1000, 1000),
    ])
    expect(layout.kind).toBe('two-landscapes-one-portrait')
    expect(layout.portraitIndex).toBe(2)
    expect(getTimelinePhotoPlacement(0, layout)).toEqual({
      gridColumn: '1',
      gridRow: '1',
    })
    expect(getTimelinePhotoPlacement(2, layout)).toEqual({
      gridColumn: '2',
      gridRow: '1 / span 2',
    })
  })

  it('keeps two portraits and one wider landscape in original column order', () => {
    const layout = getTimelineCollageLayout([
      portrait(800, 1200),
      landscape(2000, 1000),
      portrait(900, 1600),
    ])
    expect(layout.kind).toBe('two-portraits-one-landscape')
    expect(layout.columnWeights).toEqual([800 / 1200, 2, 900 / 1600])
    expect(getTimelinePhotoPlacement(1, layout)).toEqual({})
  })
})
