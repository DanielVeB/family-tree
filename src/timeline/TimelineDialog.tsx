import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { DEATH_SYMBOL } from '../components/dateSymbols'
import { formatPartialDate } from '../model/dates'
import type { FamilyTree } from '../model/tree'
import { TimelinePhotoCollage } from '../photos/PhotoGallery'
import { getTimelineEvents, type TimelineEvent } from './timeline'

interface TimelineDialogProps {
  tree: FamilyTree
  onClose: () => void
  showMemories?: boolean
}

type TransitionPhase = 'idle' | 'exiting' | 'entering'
type TransitionIntent = 'next' | 'prev' | 'jump' | 'autoplay'

const EXIT_TRANSITION_MS = 180
const ENTER_TRANSITION_MS = 260
const PLAYBACK_INTERVALS = [5000, 3000, 2000, 1000, 500] as const

function getEventDescription(
  event: TimelineEvent,
  t: TFunction,
  language: string,
): string {
  if (event.type === 'marriage') {
    return t('timeline.event.marriage', {
      first: event.people[0] ?? '',
      second: event.people[1] ?? '',
    })
  }
  if (event.type === 'memory') {
    return t('timeline.event.memory', {
      title: event.title ?? '',
      people: new Intl.ListFormat(language).format(event.people),
    })
  }
  return t(`timeline.event.${event.type}`, {
    name: event.people[0] ?? '',
  })
}

function getEventIcon(type: TimelineEvent['type']): string {
  if (type === 'birth') return '✶'
  if (type === 'death') return DEATH_SYMBOL
  if (type === 'memory') return '✧'
  return '♡'
}

function getInitialReducedMotionPreference(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export default function TimelineDialog({
  tree,
  onClose,
  showMemories = true,
}: TimelineDialogProps) {
  const { t, i18n } = useTranslation()
  const events = useMemo(() => {
    const allEvents = getTimelineEvents(tree)
    if (showMemories) return allEvents
    return allEvents
      .filter((event) => event.type !== 'memory')
      .map((event) => ({ ...event, photos: undefined }))
  }, [tree, showMemories])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speedIndex, setSpeedIndex] = useState(0)
  const [isSpeedMenuOpen, setIsSpeedMenuOpen] = useState(false)
  const [manualAnnouncement, setManualAnnouncement] = useState('')
  const [transitionPhase, setTransitionPhase] =
    useState<TransitionPhase>('idle')
  const [transitionIntent, setTransitionIntent] =
    useState<TransitionIntent>('jump')
  const [pendingIndex, setPendingIndex] = useState<number | null>(null)
  const [pendingAnnouncement, setPendingAnnouncement] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    getInitialReducedMotionPreference,
  )
  const dialogRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const speedButtonRef = useRef<HTMLButtonElement>(null)
  const wasPlayingBeforeDragRef = useRef(false)
  const isDraggingSliderRef = useRef(false)
  const previouslyFocusedRef = useRef<HTMLElement | null>(
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null,
  )

  const hasEvents = events.length > 0
  const lastIndex = events.length - 1
  const currentEvent = events[currentIndex]
  const description = currentEvent
    ? getEventDescription(currentEvent, t, i18n.language)
    : ''
  const formattedDate = currentEvent
    ? formatPartialDate(currentEvent.date, i18n.language)
    : ''
  const speedLabel = t('timeline.speedValue', {
    seconds: new Intl.NumberFormat(i18n.language).format(
      PLAYBACK_INTERVALS[speedIndex]! / 1000,
    ),
  })
  const speedButtonLabel = `${new Intl.NumberFormat(i18n.language).format(
    PLAYBACK_INTERVALS[speedIndex]! / 1000,
  )} s`

  useEffect(() => {
    const previouslyFocused = previouslyFocusedRef.current
    contentRef.current?.focus()
    return () => previouslyFocused?.focus()
  }, [])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event: MediaQueryListEvent) =>
      setPrefersReducedMotion(event.matches)
    mediaQuery.addEventListener('change', onChange)
    return () => mediaQuery.removeEventListener('change', onChange)
  }, [])

  const announceCurrentEvent = useCallback(
    (index: number) => {
      const event = events[index]
      if (!event) return
      setManualAnnouncement(
        `${getEventDescription(event, t, i18n.language)}. ${formatPartialDate(event.date, i18n.language)}`,
      )
    },
    [events, i18n.language, t],
  )

  const moveToIndex = useCallback(
    (
      index: number,
      intent: TransitionIntent,
      options: { pausePlayback: boolean; announce: boolean },
    ) => {
      const nextIndex = Math.max(0, Math.min(index, lastIndex))
      if (options.pausePlayback) {
        setIsPlaying(false)
      }
      if (nextIndex === currentIndex && transitionPhase === 'idle') return
      setTransitionIntent(intent)

      if (prefersReducedMotion || transitionPhase !== 'idle') {
        setTransitionPhase('idle')
        setPendingIndex(null)
        setCurrentIndex(nextIndex)
        if (intent === 'autoplay' && nextIndex >= lastIndex) {
          setIsPlaying(false)
        }
        if (options.announce) announceCurrentEvent(nextIndex)
        if (intent !== 'autoplay') {
          window.requestAnimationFrame(() => contentRef.current?.focus())
        }
        return
      }

      setPendingIndex(nextIndex)
      setPendingAnnouncement(options.announce)
      setTransitionPhase('exiting')
    },
    [
      announceCurrentEvent,
      currentIndex,
      lastIndex,
      prefersReducedMotion,
      transitionPhase,
    ],
  )

  useEffect(() => {
    if (transitionPhase !== 'exiting' || pendingIndex === null) return
    const timer = window.setTimeout(() => {
      setCurrentIndex(pendingIndex)
      if (pendingAnnouncement) {
        announceCurrentEvent(pendingIndex)
      }
      if (transitionIntent === 'autoplay' && pendingIndex >= lastIndex) {
        setIsPlaying(false)
      }
      setTransitionPhase('entering')
    }, EXIT_TRANSITION_MS)
    return () => window.clearTimeout(timer)
  }, [
    announceCurrentEvent,
    lastIndex,
    pendingAnnouncement,
    pendingIndex,
    transitionIntent,
    transitionPhase,
  ])

  useEffect(() => {
    if (transitionPhase !== 'entering') return
    const timer = window.setTimeout(() => {
      setTransitionPhase('idle')
      setPendingIndex(null)
      setPendingAnnouncement(false)
      if (transitionIntent !== 'autoplay') contentRef.current?.focus()
    }, ENTER_TRANSITION_MS)
    return () => window.clearTimeout(timer)
  }, [transitionIntent, transitionPhase])

  const moveToIndexRef = useRef(moveToIndex)
  useEffect(() => {
    moveToIndexRef.current = moveToIndex
  }, [moveToIndex])

  useEffect(() => {
    if (!isPlaying || !hasEvents) return
    const timer = window.setTimeout(() => {
      if (currentIndex >= lastIndex) {
        setIsPlaying(false)
        return
      }
      moveToIndexRef.current(currentIndex + 1, 'autoplay', {
        pausePlayback: false,
        announce: false,
      })
    }, PLAYBACK_INTERVALS[speedIndex])
    return () => window.clearTimeout(timer)
  }, [currentIndex, hasEvents, isPlaying, lastIndex, speedIndex])

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (isSpeedMenuOpen) {
        setIsSpeedMenuOpen(false)
        speedButtonRef.current?.focus()
        return
      }
      onClose()
      return
    }

    if (event.key === 'Tab') {
      const focusableElements =
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        )
      if (!focusableElements?.length) {
        event.preventDefault()
        return
      }
      const first = focusableElements[0]
      const last = focusableElements[focusableElements.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
      return
    }

    const target = event.target
    if (
      target instanceof HTMLElement &&
      target.closest(
        'input, select, textarea, [contenteditable="true"], [role="slider"], [role="listbox"]',
      )
    ) {
      return
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      moveToIndex(currentIndex - 1, 'prev', {
        pausePlayback: true,
        announce: true,
      })
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      moveToIndex(currentIndex + 1, 'next', {
        pausePlayback: true,
        announce: true,
      })
    }
  }

  function togglePlayback() {
    if (!hasEvents) return
    if (isPlaying) {
      setIsPlaying(false)
      return
    }
    if (currentIndex === lastIndex) {
      moveToIndex(0, 'jump', { pausePlayback: false, announce: false })
    }
    setManualAnnouncement('')
    setIsPlaying(true)
  }

  function navigateFromSlider(index: number) {
    const nextIndex = Math.max(0, Math.min(index, lastIndex))
    if (!isDraggingSliderRef.current) {
      setIsPlaying(false)
    }
    setTransitionPhase('idle')
    setPendingIndex(null)
    setPendingAnnouncement(false)
    setCurrentIndex(nextIndex)
    announceCurrentEvent(nextIndex)
  }

  function handleSliderPointerDown() {
    isDraggingSliderRef.current = true
    wasPlayingBeforeDragRef.current = isPlaying
    if (isPlaying) setIsPlaying(false)
  }

  function handleSliderPointerUp() {
    if (!isDraggingSliderRef.current) return
    isDraggingSliderRef.current = false
    if (wasPlayingBeforeDragRef.current && currentIndex < lastIndex) {
      setIsPlaying(true)
    }
    wasPlayingBeforeDragRef.current = false
  }

  return (
    <div className="dialog-backdrop timeline-backdrop">
      <div
        ref={dialogRef}
        className="panel timeline-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="timeline-title"
        onKeyDown={handleKeyDown}
      >
        <div className="timeline-dialog__header">
          <h2 id="timeline-title">{t('timeline.title')}</h2>
          <button
            className="icon-pill"
            type="button"
            aria-label={t('close')}
            onClick={onClose}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {hasEvents && currentEvent ? (
          <>
            <div
              key={`${currentEvent.type}-${currentEvent.date}-${currentIndex}`}
              ref={contentRef}
              className={`timeline-dialog__event timeline-dialog__event--${currentEvent.type} timeline-dialog__event--${transitionPhase} timeline-dialog__event--intent-${transitionIntent}`}
              tabIndex={-1}
              aria-describedby="timeline-date"
            >
              <span className="timeline-dialog__marker" aria-hidden="true">
                <span className="timeline-dialog__marker-icon">
                  {getEventIcon(currentEvent.type)}
                </span>
              </span>
              <p className="timeline-dialog__description">
                {currentEvent.type === 'memory'
                  ? currentEvent.title
                  : description}
              </p>
              {currentEvent.type === 'memory' && (
                <>
                  {currentEvent.people.length > 0 && (
                    <p>
                      {t('timeline.memory.people', {
                        people: new Intl.ListFormat(i18n.language).format(
                          currentEvent.people,
                        ),
                      })}
                    </p>
                  )}
                  {currentEvent.notes && (
                    <p>
                      {t('timeline.memory.notes', {
                        notes: currentEvent.notes,
                      })}
                    </p>
                  )}
                </>
              )}
              <time
                id="timeline-date"
                className="timeline-dialog__date"
                dateTime={currentEvent.date}
              >
                {formattedDate}
              </time>
              {currentEvent.photos && currentEvent.photos.length > 0 && (
                <TimelinePhotoCollage paths={currentEvent.photos} />
              )}
            </div>
            <p className="timeline-dialog__progress">
              {t('timeline.progress', {
                current: new Intl.NumberFormat(i18n.language).format(
                  currentIndex + 1,
                ),
                total: new Intl.NumberFormat(i18n.language).format(
                  events.length,
                ),
              })}
            </p>
            <div className="timeline-dialog__controls">
              <button
                className="button button--ghost"
                type="button"
                aria-label={t('timeline.previous')}
                disabled={currentIndex === 0 || transitionPhase !== 'idle'}
                onClick={() =>
                  moveToIndex(currentIndex - 1, 'prev', {
                    pausePlayback: true,
                    announce: true,
                  })
                }
              >
                {t('timeline.previous')}
              </button>
              <button
                className="button button--primary"
                type="button"
                aria-label={
                  isPlaying ? t('timeline.pause') : t('timeline.play')
                }
                onClick={togglePlayback}
              >
                {isPlaying ? t('timeline.pause') : t('timeline.play')}
              </button>
              <button
                className="button button--ghost"
                type="button"
                aria-label={t('timeline.next')}
                disabled={
                  currentIndex === lastIndex || transitionPhase !== 'idle'
                }
                onClick={() =>
                  moveToIndex(currentIndex + 1, 'next', {
                    pausePlayback: true,
                    announce: true,
                  })
                }
              >
                {t('timeline.next')}
              </button>
            </div>
            <div className="timeline-dialog__navigation">
              <input
                id="timeline-slide"
                type="range"
                aria-label={t('timeline.slideNavigation')}
                aria-valuetext={t('timeline.progress', {
                  current: new Intl.NumberFormat(i18n.language).format(
                    currentIndex + 1,
                  ),
                  total: new Intl.NumberFormat(i18n.language).format(
                    events.length,
                  ),
                })}
                min={0}
                max={lastIndex}
                step={1}
                value={currentIndex}
                onPointerDown={handleSliderPointerDown}
                onPointerUp={handleSliderPointerUp}
                onPointerCancel={handleSliderPointerUp}
                onChange={(event) =>
                  navigateFromSlider(Number(event.target.value))
                }
              />
            </div>
            <div className="timeline-dialog__speed">
              <button
                ref={speedButtonRef}
                className="button button--ghost timeline-dialog__speed-button"
                type="button"
                aria-label={t('timeline.speed')}
                aria-expanded={isSpeedMenuOpen}
                aria-controls="timeline-speed-options"
                onClick={() => setIsSpeedMenuOpen((open) => !open)}
              >
                <span>{speedButtonLabel}</span>
                <span className="visually-hidden"> — {speedLabel}</span>
              </button>
              {isSpeedMenuOpen && (
                <div
                  id="timeline-speed-options"
                  className="timeline-dialog__speed-menu"
                  role="group"
                  aria-label={t('timeline.speed')}
                >
                  {PLAYBACK_INTERVALS.map((interval, index) => {
                    const seconds = new Intl.NumberFormat(i18n.language).format(
                      interval / 1000,
                    )
                    const optionLabel = t('timeline.speedValue', { seconds })
                    return (
                      <button
                        key={interval}
                        className="timeline-dialog__speed-option"
                        type="button"
                        aria-label={optionLabel}
                        aria-pressed={speedIndex === index}
                        onClick={() => {
                          setSpeedIndex(index)
                          setIsSpeedMenuOpen(false)
                          speedButtonRef.current?.focus()
                        }}
                      >
                        {seconds} s
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            <span className="visually-hidden" role="status" aria-live="polite">
              {manualAnnouncement}
            </span>
          </>
        ) : (
          <div
            ref={contentRef}
            className="timeline-dialog__empty"
            tabIndex={-1}
          >
            <p>{t('timeline.empty')}</p>
            <button
              className="button button--ghost"
              type="button"
              onClick={onClose}
            >
              {t('close')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
