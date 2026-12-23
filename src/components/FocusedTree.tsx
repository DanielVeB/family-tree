import { useLayoutEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { LAYOUT_SPACING, type LayoutOrientation } from '../layout/computeLayout'
import { computeFocusedLayout } from '../layout/computeFocusedLayout'
import { formatDateYears, formatPartialDate } from '../model/dates'
import { getFocusedTree } from '../model/focusedView'
import { getDisplayName, type FamilyTree } from '../model/tree'

const cardWidth = 160

export default function FocusedTree({
  tree,
  focusedId,
  orientation,
  onSelect,
}: {
  tree: FamilyTree
  focusedId: string
  orientation: LayoutOrientation
  onSelect: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const viewportRef = useRef<HTMLDivElement>(null)
  const focusedTree = useMemo(
    () => getFocusedTree(tree, focusedId),
    [tree, focusedId],
  )
  const layout = useMemo(
    () => computeFocusedLayout(focusedTree, cardWidth, orientation),
    [focusedTree, orientation],
  )

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const point = layout.positions[focusedId]
    if (!viewport || !point) return
    viewport.scrollLeft = point.x + cardWidth / 2 - viewport.clientWidth / 2
    viewport.scrollTop =
      point.y + LAYOUT_SPACING.cardHeight / 2 - viewport.clientHeight / 2
  }, [focusedId, layout])

  return (
    <div
      ref={viewportRef}
      className="focused-tree"
      role="region"
      aria-label={t('treeCanvas')}
      tabIndex={0}
    >
      <div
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
              className={`person-card focused-tree__card${person.id === focusedId ? ' person-card--selected' : ''}`}
              style={{ left: point.x, top: point.y, width: cardWidth }}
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
            </div>
          )
        })}
      </div>
    </div>
  )
}
