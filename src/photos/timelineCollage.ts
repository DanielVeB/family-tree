export interface PhotoDimensions {
  width: number
  height: number
}

export type TimelineCollageKind =
  | 'single'
  | 'pair'
  | 'three-portraits'
  | 'three-landscapes'
  | 'two-landscapes-one-portrait'
  | 'two-portraits-one-landscape'

export interface TimelineCollageLayout {
  kind: TimelineCollageKind
  columnWeights: number[]
  portraitIndex: number | null
  singlePortrait: boolean
}

function aspectRatio(dimensions: PhotoDimensions | undefined) {
  if (!dimensions || dimensions.width <= 0 || dimensions.height <= 0) return 1
  return dimensions.width / dimensions.height
}

export function getTimelineCollageLayout(
  dimensions: readonly (PhotoDimensions | undefined)[],
): TimelineCollageLayout {
  const aspectRatios = dimensions.map(aspectRatio)
  const portraitIndexes = aspectRatios.flatMap((ratio, index) =>
    ratio <= 1 ? [index] : [],
  )

  if (dimensions.length <= 1) {
    return {
      kind: 'single',
      columnWeights: [2],
      portraitIndex: portraitIndexes[0] ?? null,
      singlePortrait: Boolean(dimensions[0] && portraitIndexes.length > 0),
    }
  }

  if (dimensions.length === 2) {
    return {
      kind: 'pair',
      columnWeights: aspectRatios,
      portraitIndex: null,
      singlePortrait: false,
    }
  }

  if (portraitIndexes.length === 3) {
    return {
      kind: 'three-portraits',
      columnWeights: aspectRatios,
      portraitIndex: null,
      singlePortrait: false,
    }
  }

  if (portraitIndexes.length === 0) {
    return {
      kind: 'three-landscapes',
      columnWeights: [
        aspectRatios[0]!,
        (aspectRatios[1]! + aspectRatios[2]!) / 4,
      ],
      portraitIndex: null,
      singlePortrait: false,
    }
  }

  if (portraitIndexes.length === 1) {
    const portraitIndex = portraitIndexes[0]!
    const landscapeIndexes = [0, 1, 2].filter(
      (index) => index !== portraitIndex,
    )
    const portraitOnLeft = portraitIndex === 0
    const portraitWeight = aspectRatios[portraitIndex]!
    const landscapeWeight =
      (aspectRatios[landscapeIndexes[0]!]! +
        aspectRatios[landscapeIndexes[1]!]!) /
      4
    return {
      kind: 'two-landscapes-one-portrait',
      columnWeights: portraitOnLeft
        ? [portraitWeight, landscapeWeight]
        : [landscapeWeight, portraitWeight],
      portraitIndex,
      singlePortrait: false,
    }
  }

  return {
    kind: 'two-portraits-one-landscape',
    columnWeights: aspectRatios,
    portraitIndex: null,
    singlePortrait: false,
  }
}

export function getTimelinePhotoPlacement(
  index: number,
  layout: TimelineCollageLayout,
): { gridColumn?: string; gridRow?: string } {
  if (layout.kind === 'three-landscapes') {
    return index === 0
      ? { gridColumn: '1', gridRow: '1 / span 2' }
      : { gridColumn: '2', gridRow: String(index) }
  }

  if (layout.kind === 'two-landscapes-one-portrait') {
    const portraitColumn = layout.portraitIndex === 0 ? 1 : 2
    if (index === layout.portraitIndex) {
      return {
        gridColumn: String(portraitColumn),
        gridRow: '1 / span 2',
      }
    }
    const landscapeIndexes = [0, 1, 2].filter(
      (photoIndex) => photoIndex !== layout.portraitIndex,
    )
    return {
      gridColumn: String(portraitColumn === 1 ? 2 : 1),
      gridRow: String(landscapeIndexes.indexOf(index) + 1),
    }
  }

  return {}
}
