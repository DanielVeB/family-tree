import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { type LayoutOrientation } from '../layout/computeLayout'
import { computeFocusedLayout } from '../layout/computeFocusedLayout'
import { formatDateYears, formatPartialDate } from '../model/dates'
import { getFocusedTree } from '../model/focusedView'
import { getDisplayName, type FamilyTree, type PersonNode } from '../model/tree'

const cardWidth = 160

export default function FocusedTree({
  tree,
  focusedId,
  orientation,
  scrollRef,
  onSelect,
  onEdit,
}: {
  tree: FamilyTree
  focusedId: string
  orientation: LayoutOrientation
  scrollRef: RefObject<HTMLDivElement | null>
  onSelect: (id: string) => void
  onEdit: (person: PersonNode) => void
}) {
  const { t, i18n } = useTranslation()
  const surfaceRef = useRef<HTMLDivElement>(null)
  const focusedTree = useMemo(
    () => getFocusedTree(tree, focusedId),
    [tree, focusedId],
  )
  const layout = useMemo(
    () => computeFocusedLayout(focusedTree, cardWidth, orientation),
    [focusedTree, orientation],
  )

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
      surfaceLeft + point.x + cardWidth / 2 - viewport.clientWidth / 2
  }, [focusedId, layout, scrollRef])

  return (
    <div className="focused-tree" role="region" aria-label={t('treeCanvas')}>
      <div
        ref={surfaceRef}
        className="focused-tree__surface"
        style={{ width: layout.width, height: layout.height }}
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
        {focusedTree.nodes.map((person) => {
          const point = layout.positions[person.id]
          if (!point) return null
          const name = getDisplayName(person)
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
                aria-pressed={person.id === focusedId}
                onClick={() => onSelect(person.id)}
              >
                <span className="person-card__avatar" aria-hidden="true">
                  {initials}
                </span>
                <span className="person-card__copy">
                  <span className="person-card__name">{name}</span>
                  {dates && <span className="person-card__dates">{dates}</span>}
                </span>
              </button>
              <div
                className="person-card__controls"
                role="toolbar"
                aria-label={t('nodeActions.groupLabel', { name })}
              >
                <div className="person-card__control-wrap">
                  <button
                    type="button"
                    className="icon-pill person-card__control person-card__control--info"
                    aria-label={t('nodeActions.info')}
                    title={t('nodeActions.info')}
                    onClick={() => onEdit(person)}
                  >
                    <span aria-hidden="true">ℹ</span>
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
