import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDateYears, formatPartialDate } from '../model/dates'
import {
  getFocusedRelationships,
  getPeopleDirectory,
} from '../model/focusedView'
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
  inactive: boolean
  onSelect: (id: string) => void
  onEdit: (person: PersonNode) => void
  onAddRelative: (kind: RelativeKind) => void
  onShowCanvas: () => void
}

export default function FocusedFamilyView({
  tree,
  focusedId,
  inactive,
  onSelect,
  onEdit,
  onAddRelative,
  onShowCanvas,
}: FocusedFamilyViewProps) {
  const { t, i18n } = useTranslation()
  const [directoryOpen, setDirectoryOpen] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const headingRef = useRef<HTMLHeadingElement>(null)
  const directoryButtonRef = useRef<HTMLButtonElement>(null)
  const directoryHeadingRef = useRef<HTMLHeadingElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  const directory = useMemo(() => getPeopleDirectory(tree), [tree])
  const relationships = useMemo(
    () => (focusedId ? getFocusedRelationships(tree, focusedId) : null),
    [tree, focusedId],
  )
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

  function personButton(node: PersonNode, weddingDate?: string) {
    const dates = years(node)
    return (
      <button
        className="focused-person-link"
        type="button"
        onClick={() => navigate(node.id)}
      >
        <span>{getDisplayName(node)}</span>
        {dates && <span className="focused-person-link__caption">{dates}</span>}
        {weddingDate && (
          <span className="focused-person-link__caption">
            {t('focused.weddingDate', {
              date: formatPartialDate(
                weddingDate,
                i18n.resolvedLanguage ?? 'en',
              ),
            })}
          </span>
        )}
      </button>
    )
  }

  const sections = relationships
    ? [
        {
          kind: 'parent' as const,
          title: t('parents'),
          people: relationships.parents,
        },
        {
          kind: 'partner' as const,
          title: t('partners'),
          people: relationships.partners,
        },
        {
          kind: 'child' as const,
          title: t('children'),
          people: relationships.children,
        },
        {
          kind: 'sibling' as const,
          title: t('siblings'),
          people: relationships.siblings,
        },
      ]
    : []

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
        ) : person && relationships ? (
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
            {sections.map((section) => (
              <section className="focused-view__section" key={section.kind}>
                <div className="focused-view__section-heading">
                  <h2>{section.title}</h2>
                  <button
                    className="icon-pill"
                    type="button"
                    aria-label={t(
                      `nodeActions.add${section.kind[0]!.toUpperCase()}${section.kind.slice(1)}`,
                    )}
                    disabled={
                      section.kind === 'parent' &&
                      getParentCount(tree, person.id) >= 2
                    }
                    onClick={() => onAddRelative(section.kind)}
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                </div>
                {section.people.length ? (
                  <ul className="focused-view__people">
                    {section.people.map((node) => {
                      const edge =
                        section.kind === 'partner'
                          ? tree.edges.find(
                              (candidate) =>
                                candidate.type === 'marriage' &&
                                ((candidate.from === person.id &&
                                  candidate.to === node.id) ||
                                  (candidate.to === person.id &&
                                    candidate.from === node.id)),
                            )
                          : undefined
                      return (
                        <li key={node.id}>
                          {personButton(
                            node,
                            edge?.type === 'marriage'
                              ? edge.dateOfMarriage
                              : undefined,
                          )}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p>{t('relation.none')}</p>
                )}
              </section>
            ))}
            {relationships.coParents.length > 0 && (
              <section className="focused-view__section">
                <h2>{t('focused.coParents')}</h2>
                <ul className="focused-view__people">
                  {relationships.coParents.map((node) => (
                    <li key={node.id}>{personButton(node)}</li>
                  ))}
                </ul>
              </section>
            )}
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
