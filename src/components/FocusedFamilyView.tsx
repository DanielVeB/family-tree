import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDateYears } from '../model/dates'
import { getPeopleDirectory } from '../model/focusedView'
import { type LayoutOrientation } from '../layout/computeLayout'
import FocusedTree from './FocusedTree'
import {
  getDisplayName,
  getParentCount,
  type FamilyTree,
  type PersonNode,
  type RelativeKind,
} from '../model/tree'

interface FocusedFamilyViewProps {
  tree: FamilyTree
  focusedId: string | null
  orientation: LayoutOrientation
  inactive: boolean
  onSelect: (id: string) => void
  onEdit: (person: PersonNode) => void
  onAddRelative: (kind: RelativeKind) => void
  onShowCanvas: () => void
}

export default function FocusedFamilyView({
  tree,
  focusedId,
  orientation,
  inactive,
  onSelect,
  onEdit,
  onAddRelative,
  onShowCanvas,
}: FocusedFamilyViewProps) {
  const { t } = useTranslation()
  const [directoryOpen, setDirectoryOpen] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const headingRef = useRef<HTMLHeadingElement>(null)
  const directoryButtonRef = useRef<HTMLButtonElement>(null)
  const directoryHeadingRef = useRef<HTMLHeadingElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  const directory = useMemo(() => getPeopleDirectory(tree), [tree])
  const person = tree.nodes.find(({ id }) => id === focusedId)
  const validHistory = history.filter((id) =>
    tree.nodes.some((node) => node.id === id),
  )

  function navigate(id: string) {
    if (focusedId && focusedId !== id) {
      setHistory((previous) => [...previous, focusedId])
    }
    onSelect(id)
    setDirectoryOpen(false)
    window.requestAnimationFrame(() => {
      if (viewRef.current) viewRef.current.scrollTop = 0
      headingRef.current?.focus({ preventScroll: true })
    })
  }

  function goBack() {
    const id = validHistory.at(-1)
    if (!id) return
    setHistory(validHistory.slice(0, -1))
    onSelect(id)
    window.requestAnimationFrame(() => {
      if (viewRef.current) viewRef.current.scrollTop = 0
      headingRef.current?.focus({ preventScroll: true })
    })
  }

  const years = (node: PersonNode) =>
    formatDateYears(
      node.data.dateOfBirth,
      node.data.dateOfDeath,
      (year) => t('person.dates.born', { year }),
      (year) => t('person.dates.died', { year }),
      (from, to) => t('person.dates.range', { from, to }),
    )

  function personButton(node: PersonNode) {
    const dates = years(node)
    return (
      <button
        className="focused-person-link"
        type="button"
        onClick={() => navigate(node.id)}
      >
        <span>{getDisplayName(node)}</span>
        {dates && <span className="focused-person-link__caption">{dates}</span>}
      </button>
    )
  }

  return (
    <div
      ref={viewRef}
      className="focused-view"
      inert={inactive}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && directoryOpen) {
          event.stopPropagation()
          setDirectoryOpen(false)
          directoryButtonRef.current?.focus()
        }
      }}
    >
      <div className="focused-view__content">
        <div className="focused-view__navigation">
          <button
            className="button button--ghost"
            type="button"
            disabled={validHistory.length === 0 || directoryOpen}
            onClick={goBack}
          >
            {t('focused.back')}
          </button>
          <button
            ref={directoryButtonRef}
            className="button button--ghost"
            type="button"
            aria-expanded={directoryOpen}
            onClick={() => {
              const nextOpen = !directoryOpen
              setDirectoryOpen(nextOpen)
              if (nextOpen) {
                window.requestAnimationFrame(() =>
                  directoryHeadingRef.current?.focus(),
                )
              }
            }}
          >
            {directoryOpen
              ? t('focused.closeDirectory')
              : t('focused.directory')}
          </button>
        </div>
        {directoryOpen ? (
          <section aria-label={t('focused.directory')}>
            <h2 ref={directoryHeadingRef} tabIndex={-1}>
              {t('focused.directory')}
            </h2>
            {directory.map((part, index) => (
              <section key={index}>
                <h3>{t('focused.part', { number: index + 1 })}</h3>
                {part.generations.map((generation) => (
                  <section key={generation.layer}>
                    <h4>
                      {t('focused.generation', { level: generation.layer + 1 })}
                    </h4>
                    <ul className="focused-view__people">
                      {generation.people.map((node) => (
                        <li key={node.id}>{personButton(node)}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </section>
            ))}
          </section>
        ) : person ? (
          <>
            <section
              className="focused-view__identity"
              id={`person-${person.id}`}
              tabIndex={-1}
            >
              <h1 ref={headingRef} tabIndex={-1}>
                {getDisplayName(person)}
              </h1>
              {years(person) && <p>{years(person)}</p>}
              <button
                className="button button--ghost focused-view__edit"
                type="button"
                onClick={() => onEdit(person)}
              >
                {t('focused.details')}
              </button>
            </section>
            <FocusedTree
              tree={tree}
              focusedId={person.id}
              orientation={orientation}
              onSelect={navigate}
            />
            <div
              className="focused-view__actions"
              role="group"
              aria-label={t('nodeActions.groupLabel', {
                name: getDisplayName(person),
              })}
            >
              {(
                [
                  ['parent', 'nodeActions.addParent'],
                  ['partner', 'nodeActions.addPartner'],
                  ['child', 'nodeActions.addChild'],
                  ['sibling', 'nodeActions.addSibling'],
                ] as const
              ).map(([kind, label]) => (
                <button
                  className="button button--ghost"
                  key={kind}
                  type="button"
                  disabled={
                    kind === 'parent' && getParentCount(tree, person.id) >= 2
                  }
                  onClick={() => onAddRelative(kind)}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </>
        ) : (
          <section>
            <p>{t('focused.noPeople')}</p>
            <button
              className="button button--ghost"
              type="button"
              onClick={onShowCanvas}
            >
              {t('focused.showCanvas')}
            </button>
          </section>
        )}
      </div>
    </div>
  )
}
