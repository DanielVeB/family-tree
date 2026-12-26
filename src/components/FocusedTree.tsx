import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { computeFocusedLayout } from '../layout/computeFocusedLayout'
import { type LayoutOrientation } from '../layout/computeLayout'
import { formatDateYears, formatPartialDate } from '../model/dates'
import { getFocusedTree } from '../model/focusedView'
import { getDisplayName, type FamilyTree, type PersonNode } from '../model/tree'
import OrientationIcon from './OrientationIcon'
import { PhotoAvatar } from '../photos/PhotoGallery'

const cardWidth = 160

export default function FocusedTree({
  tree,
  focusedId,
  orientation,
  onChangeOrientation,
  scale,
  onScaleChange,
  scrollRef,
  controlsHost,
  onSelect,
  onEdit,
}: {
  tree: FamilyTree
  focusedId: string
  orientation: LayoutOrientation
  onChangeOrientation: (orientation: LayoutOrientation) => void
  scale: number
  onScaleChange: (scale: number) => void
  scrollRef: RefObject<HTMLDivElement | null>
  controlsHost: HTMLDivElement | null
  onSelect: (id: string) => void
  onEdit: (person: PersonNode) => void
}) {
  const { t, i18n } = useTranslation()
  const surfaceRef = useRef<HTMLDivElement>(null)
  const scaleRef = useRef(scale)
  const displayedScaleRef = useRef(scale)
  const pendingScroll = useRef<{ left: number; top: number } | null>(null)
  const pinch = useRef<{ distance: number; scale: number } | null>(null)
  const pan = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const focusedTree = useMemo(
    () => getFocusedTree(tree, focusedId),
    [tree, focusedId],
  )
  const layout = useMemo(
    () => computeFocusedLayout(focusedTree, cardWidth, orientation),
    [focusedTree, orientation],
  )
  const connectionCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const edge of tree.edges) {
      counts.set(edge.from, (counts.get(edge.from) ?? 0) + 1)
      counts.set(edge.to, (counts.get(edge.to) ?? 0) + 1)
    }
    return counts
  }, [tree.edges])

  useLayoutEffect(() => {
    const viewport = scrollRef.current
    const surface = surfaceRef.current
    const point = layout.positions[focusedId]
    if (!viewport || !surface || !point) return
    const surfaceLeft =
      surface.getBoundingClientRect().left -
      viewport.getBoundingClientRect().left +
      viewport.scrollLeft
    viewport.scrollLeft =
      surfaceLeft +
      (point.x + cardWidth / 2) * scaleRef.current -
      viewport.clientWidth / 2
  }, [focusedId, layout, scrollRef])

  useLayoutEffect(() => {
    scaleRef.current = scale
    displayedScaleRef.current = scale
    const viewport = scrollRef.current
    if (viewport && pendingScroll.current) {
      viewport.scrollLeft = pendingScroll.current.left
      viewport.scrollTop = pendingScroll.current.top
      pendingScroll.current = null
    }
  }, [scale, scrollRef])

  const zoomTo = useCallback(
    (requested: number, x?: number, y?: number) => {
      const viewport = scrollRef.current
      const surface = surfaceRef.current
      if (!viewport || !surface) return
      const next = Math.max(0.25, Math.min(2, requested))
      const current = scaleRef.current
      if (next === current) return
      const bounds = viewport.getBoundingClientRect()
      const surfaceBounds = surface.getBoundingClientRect()
      const anchorX = x ?? bounds.left + bounds.width / 2
      const anchorY = y ?? bounds.top + bounds.height / 2
      const ratio = next / displayedScaleRef.current
      pendingScroll.current = {
        left:
          viewport.scrollLeft + (anchorX - surfaceBounds.left) * (ratio - 1),
        top: viewport.scrollTop + (anchorY - surfaceBounds.top) * (ratio - 1),
      }
      scaleRef.current = next
      onScaleChange(next)
    },
    [onScaleChange, scrollRef],
  )

  useEffect(() => {
    const surface = surfaceRef.current
    if (!surface) return
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      zoomTo(
        scaleRef.current * (event.deltaY < 0 ? 1.1 : 0.9),
        event.clientX,
        event.clientY,
      )
    }
    function touchStart(event: TouchEvent) {
      if (event.touches.length === 1) {
        const touch = event.touches[0]!
        pan.current = { x: touch.clientX, y: touch.clientY, moved: false }
      }
      if (event.touches.length !== 2) return
      pan.current = null
      const [a, b] = [event.touches[0]!, event.touches[1]!]
      pinch.current = {
        distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        scale: scaleRef.current,
      }
    }
    function touchMove(event: TouchEvent) {
      if (event.touches.length === 1 && pan.current) {
        const touch = event.touches[0]!
        const dx = touch.clientX - pan.current.x
        const dy = touch.clientY - pan.current.y
        if (pan.current.moved || Math.hypot(dx, dy) > 4) {
          event.preventDefault()
          const viewport = scrollRef.current
          if (viewport) {
            viewport.scrollLeft -= dx
            viewport.scrollTop -= dy
          }
          pan.current = { x: touch.clientX, y: touch.clientY, moved: true }
        }
        return
      }
      if (
        event.touches.length !== 2 ||
        !pinch.current ||
        !pinch.current.distance
      )
        return
      event.preventDefault()
      const [a, b] = [event.touches[0]!, event.touches[1]!]
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      zoomTo(
        (pinch.current.scale * distance) / pinch.current.distance,
        (a.clientX + b.clientX) / 2,
        (a.clientY + b.clientY) / 2,
      )
    }
    function touchEnd(event: TouchEvent) {
      if (event.touches.length < 2) {
        pinch.current = null
        const touch = event.touches[0]
        pan.current = touch
          ? { x: touch.clientX, y: touch.clientY, moved: true }
          : null
      }
    }
    surface.addEventListener('wheel', wheel, { passive: false })
    surface.addEventListener('touchstart', touchStart, { passive: true })
    surface.addEventListener('touchmove', touchMove, { passive: false })
    surface.addEventListener('touchend', touchEnd)
    surface.addEventListener('touchcancel', touchEnd)
    return () => {
      surface.removeEventListener('wheel', wheel)
      surface.removeEventListener('touchstart', touchStart)
      surface.removeEventListener('touchmove', touchMove)
      surface.removeEventListener('touchend', touchEnd)
      surface.removeEventListener('touchcancel', touchEnd)
    }
  }, [scrollRef, zoomTo])

  return (
    <>
      {controlsHost &&
        createPortal(
          <div
            className="canvas-controls"
            role="group"
            aria-label={t('canvasControls')}
          >
            <button
              type="button"
              className="icon-pill"
              aria-label={t('zoomIn')}
              onClick={() => zoomTo(scaleRef.current * 1.2)}
            >
              +
            </button>
            <button
              type="button"
              className="icon-pill"
              aria-label={t('zoomOut')}
              onClick={() => zoomTo(scaleRef.current / 1.2)}
            >
              −
            </button>
            <button
              type="button"
              className="icon-pill icon-pill--fit"
              aria-label={t('fitToScreen')}
              onClick={() => {
                const viewport = scrollRef.current
                const surface = surfaceRef.current
                if (
                  !viewport ||
                  !surface ||
                  !viewport.clientWidth ||
                  !viewport.clientHeight
                )
                  return
                const next = Math.max(
                  0.25,
                  Math.min(
                    2,
                    viewport.clientWidth / layout.width,
                    viewport.clientHeight / layout.height,
                  ),
                )
                const bounds = viewport.getBoundingClientRect()
                const surfaceBounds = surface.getBoundingClientRect()
                pendingScroll.current = {
                  left:
                    viewport.scrollLeft +
                    surfaceBounds.left -
                    bounds.left -
                    Math.max(
                      0,
                      (viewport.clientWidth - layout.width * next) / 2,
                    ),
                  top: viewport.scrollTop + surfaceBounds.top - bounds.top,
                }
                if (next === scaleRef.current) {
                  viewport.scrollLeft = pendingScroll.current.left
                  viewport.scrollTop = pendingScroll.current.top
                  pendingScroll.current = null
                } else {
                  scaleRef.current = next
                  onScaleChange(next)
                }
              }}
            >
              ↔
            </button>
            <div
              className="canvas-controls__orientation"
              role="group"
              aria-label={t('orientation.label')}
            >
              <button
                type="button"
                aria-label={t('orientation.vertical')}
                aria-pressed={orientation === 'vertical'}
                onClick={() => onChangeOrientation('vertical')}
              >
                <OrientationIcon orientation="vertical" />
              </button>
              <button
                type="button"
                aria-label={t('orientation.horizontal')}
                aria-pressed={orientation === 'horizontal'}
                onClick={() => onChangeOrientation('horizontal')}
              >
                <OrientationIcon orientation="horizontal" />
              </button>
            </div>
          </div>,
          controlsHost,
        )}
      <div
        className="focused-tree"
        role="region"
        aria-label={t('treeCanvas')}
        style={{ width: layout.width * scale, height: layout.height * scale }}
      >
        <div
          ref={surfaceRef}
          className="focused-tree__surface"
          style={{
            width: layout.width,
            height: layout.height,
            transform: `scale(${scale})`,
          }}
        >
          <svg
            className="tree-lines"
            width={layout.width}
            height={layout.height}
            aria-hidden="true"
          >
            {layout.edgePaths.map(
              ({ edge, path, people, dots, dateLabelPosition }, index) => (
                <g
                  key={`${edge.type}-${edge.from}-${edge.to}-${index}`}
                  className={
                    people.includes(focusedId)
                      ? 'tree-line-group--selected'
                      : undefined
                  }
                >
                  <path d={path} />
                  {dots.map((dot, dotIndex) => (
                    <circle key={dotIndex} cx={dot.x} cy={dot.y} r="3" />
                  ))}
                  {edge.type === 'marriage' &&
                    edge.dateOfMarriage &&
                    dateLabelPosition && (
                      <text
                        className="marriage-date-label"
                        x={dateLabelPosition.x}
                        y={dateLabelPosition.y}
                        textAnchor="middle"
                      >
                        {formatPartialDate(
                          edge.dateOfMarriage,
                          i18n.resolvedLanguage ?? 'en',
                        )}
                      </text>
                    )}
                </g>
              ),
            )}
          </svg>
          {focusedTree.nodes.map((person, index) => {
            const point = layout.positions[person.id]
            if (!point) return null
            const name = getDisplayName(person)
            const count = connectionCounts.get(person.id) ?? 0
            const dates = formatDateYears(
              person.data.dateOfBirth,
              person.data.dateOfDeath,
              (year) => t('person.dates.born', { year }),
              (year) => t('person.dates.died', { year }),
              (from, to) => t('person.dates.range', { from, to }),
            )
            const initials =
              `${person.data.firstName.charAt(0)}${(person.data.lastName ?? '').charAt(0)}`.toLocaleUpperCase()
            return (
              <div
                key={person.id}
                id={`person-${person.id}`}
                className={`person-card focused-tree__card${person.id === focusedId ? ' person-card--selected' : ''}`}
                style={{ left: point.x, top: point.y, width: cardWidth }}
                tabIndex={-1}
              >
                <button
                  type="button"
                  className="person-card__identity"
                  aria-label={name}
                  aria-describedby={
                    person.id !== focusedId
                      ? `focused-tree-connections-${index}`
                      : undefined
                  }
                  aria-pressed={person.id === focusedId}
                  onClick={() => onSelect(person.id)}
                >
                  <PhotoAvatar
                    path={person.data.profilePhoto}
                    initials={initials}
                  />
                  <span className="person-card__copy">
                    <span className="person-card__name">{name}</span>
                    {dates && (
                      <span className="person-card__dates">{dates}</span>
                    )}
                  </span>
                  {person.id !== focusedId && (
                    <span className="focused-tree__connections">
                      <span aria-hidden="true">+ {count}</span>
                      <span
                        className="visually-hidden"
                        id={`focused-tree-connections-${index}`}
                      >
                        {t('focused.connections', { count })}
                      </span>
                    </span>
                  )}
                </button>
                {person.id === focusedId && (
                  <div className="person-card__controls">
                    <button
                      type="button"
                      className="person-card__control person-card__control--info focused-tree__info"
                      aria-label={t('nodeActions.info')}
                      title={t('nodeActions.info')}
                      onClick={() => onEdit(person)}
                    >
                      <span aria-hidden="true">ℹ</span>
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
