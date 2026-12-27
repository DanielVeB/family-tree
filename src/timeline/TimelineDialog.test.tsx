import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nextProvider } from 'react-i18next'
import TimelineDialog from './TimelineDialog'
import { createEmptyTree, type FamilyTree } from '../model/tree'
import i18n from '../i18n'

const tree: FamilyTree = {
  ...createEmptyTree(),
  nodes: [
    {
      id: 'a',
      data: { firstName: 'Anna', dateOfBirth: '1987-01' },
      metaData: { layer: 0, order: 0 },
    },
    {
      id: 'b',
      data: { firstName: 'Jan', dateOfDeath: '2020' },
      metaData: { layer: 0, order: 1 },
    },
  ],
  edges: [],
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('TimelineDialog', () => {
  it('hides memories and photo controls when the source is not a folder', () => {
    const treeWithMemories: FamilyTree = {
      ...tree,
      nodes: tree.nodes.map((node) =>
        node.id === 'a'
          ? { ...node, data: { ...node.data, birthPhotos: ['birth.jpg'] } }
          : node,
      ),
      memories: [
        { id: 'm', title: 'Fictional memory', date: '1990', personIds: ['a'] },
      ],
    }
    render(
      <TimelineDialog
        tree={treeWithMemories}
        onClose={vi.fn()}
        showMemories={false}
      />,
    )
    expect(screen.getByText('Birth of Anna')).toBeInTheDocument()
    expect(screen.queryByText('Fictional memory')).not.toBeInTheDocument()
    expect(screen.queryByText('Photo unavailable')).not.toBeInTheDocument()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
  })

  it('starts paused, navigates with buttons and arrow keys, and restores focus on close', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const onClose = vi.fn()
    const { unmount } = render(<TimelineDialog tree={tree} onClose={onClose} />)
    const dialog = screen.getByRole('dialog')

    expect(dialog).toBeInTheDocument()
    expect(screen.getByText('Birth of Anna')).toBeInTheDocument()
    expect(screen.getByText('January 1987')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    expect(document.activeElement).toHaveClass('timeline-dialog__event')

    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    await screen.findByText('Death of Jan')
    expect(screen.getByText('2020')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()

    fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
    await screen.findByText('Birth of Anna')

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await screen.findByText('Death of Jan')
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
    unmount()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('plays every five seconds, pauses at the end, and restarts from the first event', () => {
    vi.useFakeTimers()
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    act(() => vi.advanceTimersByTime(5000))
    act(() => vi.advanceTimersByTime(260))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5000))
    act(() => vi.advanceTimersByTime(260))
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    expect(screen.getByText('2 of 2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(400))
    expect(screen.getByText('Birth of Anna')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
  })

  it('clears the playback timer when the dialog closes', () => {
    vi.useFakeTimers()
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')
    const { unmount } = render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))

    unmount()
    expect(clearTimeoutSpy).toHaveBeenCalled()
  })

  it.each([
    ['5 s per slide', 5000],
    ['3 s per slide', 3000],
    ['2 s per slide', 2000],
    ['1 s per slide', 1000],
    ['0.5 s per slide', 500],
  ])('plays at speed setting %s', (label, interval) => {
    vi.useFakeTimers()
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Playback speed' }))
    const option = screen.getByRole('button', { name: label })
    fireEvent.click(option)
    expect(
      screen.getByRole('button', { name: 'Playback speed' }),
    ).toHaveTextContent(`${label.split(' ')[0]} s`)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(interval - 1))
    expect(screen.getByText('Birth of Anna')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
  })

  it('shows exactly five speed options and highlights the selected one', () => {
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Playback speed' }))
    const options = screen
      .getByRole('group', { name: 'Playback speed' })
      .querySelectorAll('button')
    expect(options).toHaveLength(5)
    expect(
      screen.getByRole('button', { name: '5 s per slide' }),
    ).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: '3 s per slide' }))
    const speedButton = screen.getByRole('button', { name: 'Playback speed' })
    expect(speedButton).toHaveTextContent('3 s')
    fireEvent.click(speedButton)
    expect(
      screen.getByRole('button', { name: '3 s per slide' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('updates the interval during playback without stealing speed-button focus', () => {
    vi.useFakeTimers()
    const longerTree: FamilyTree = {
      ...tree,
      nodes: [
        ...tree.nodes,
        {
          id: 'c',
          data: { firstName: 'Ewa', dateOfBirth: '2021' },
          metaData: { layer: 0, order: 2 },
        },
      ],
    }
    render(<TimelineDialog tree={longerTree} onClose={vi.fn()} />)
    const speedButton = screen.getByRole('button', { name: 'Playback speed' })
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(1000))
    fireEvent.click(speedButton)
    fireEvent.click(screen.getByRole('button', { name: '0.5 s per slide' }))
    expect(speedButton).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(500))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(260))
    expect(speedButton).toHaveFocus()
  })

  it('pauses and resumes using the selected interval', () => {
    vi.useFakeTimers()
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Playback speed' }))
    fireEvent.click(screen.getByRole('button', { name: '1 s per slide' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(500))
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByText('Birth of Anna')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(1000))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
  })

  it('stops at the last event with reduced motion enabled', () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    )
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Playback speed' }))
    fireEvent.click(screen.getByRole('button', { name: '0.5 s per slide' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(500))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('keeps keyboard focus inside the dialog', () => {
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    const nextButton = screen.getByRole('button', { name: 'Next' })
    const closeButton = screen.getByRole('button', { name: 'Close' })
    nextButton.focus()
    const dialog = screen.getByRole('dialog')
    const focusable = dialog.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    )
    expect(document.activeElement).toBe(nextButton)
    expect(focusable[0]).toBe(closeButton)
    const slider = screen.getByRole('slider', { name: 'Go to slide' })
    expect(focusable[focusable.length - 1]).toBe(slider)

    slider.focus()
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(closeButton).toHaveFocus()
  })

  it('shows a usable empty state and translates event date precision', async () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <TimelineDialog
        tree={{ version: 1, nodes: [], edges: [] }}
        onClose={onClose}
      />,
    )
    expect(
      screen.getByText('There are no dated events in this tree yet.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByText('Close'))
    expect(onClose).toHaveBeenCalledOnce()

    await i18n.changeLanguage('pl')
    rerender(<TimelineDialog tree={tree} onClose={onClose} />)
    expect(screen.getByText('Narodziny: Anna')).toBeInTheDocument()
    expect(screen.getByText('styczeń 1987')).toBeInTheDocument()
    const speedButton = screen.getByRole('button', {
      name: 'Prędkość odtwarzania',
    })
    fireEvent.click(speedButton)
    fireEvent.click(screen.getByRole('button', { name: '0,5 s na slajd' }))
    expect(speedButton).toHaveTextContent('0,5 s')
  })

  it('scrubs one slide at a time and reflects autoplay movement', () => {
    vi.useFakeTimers()
    const longerTree: FamilyTree = {
      ...tree,
      nodes: [
        ...tree.nodes,
        {
          id: 'c',
          data: { firstName: 'Ewa', dateOfBirth: '2021' },
          metaData: { layer: 0, order: 2 },
        },
      ],
    }
    render(<TimelineDialog tree={longerTree} onClose={vi.fn()} />)
    const slider = screen.getByRole('slider', { name: 'Go to slide' })
    expect(slider).toHaveAttribute('min', '0')
    expect(slider).toHaveAttribute('max', '2')
    expect(slider).toHaveAttribute('step', '1')
    fireEvent.change(slider, { target: { value: '2' } })
    expect(screen.getByText('Birth of Ewa')).toBeInTheDocument()
    expect(slider).toHaveValue('2')

    fireEvent.change(slider, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(5000))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
    expect(slider).toHaveValue('1')
  })

  it('pauses while dragging the navigation slider and resumes only if it was playing', () => {
    vi.useFakeTimers()
    const longerTree: FamilyTree = {
      ...tree,
      nodes: [
        ...tree.nodes,
        {
          id: 'c',
          data: { firstName: 'Ewa', dateOfBirth: '2021' },
          metaData: { layer: 0, order: 2 },
        },
      ],
    }
    render(<TimelineDialog tree={longerTree} onClose={vi.fn()} />)
    const slider = screen.getByRole('slider', { name: 'Go to slide' })
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    fireEvent.pointerDown(slider)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    fireEvent.change(slider, { target: { value: '1' } })
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
    fireEvent.pointerUp(slider)
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5000))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Birth of Ewa')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
    fireEvent.pointerDown(slider)
    fireEvent.change(slider, { target: { value: '0' } })
    fireEvent.pointerUp(slider)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument()
  })

  it('applies advanced transition classes during navigation', async () => {
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => {
      const event = document.querySelector('.timeline-dialog__event')
      expect(event).toBeTruthy()
      expect(event).toHaveClass('timeline-dialog__event--entering')
      expect(event).toHaveClass('timeline-dialog__event--intent-next')
    })
  })

  it('shows custom memory titles, associated people, notes, and photos', async () => {
    const memoryTree: FamilyTree = {
      ...tree,
      memories: [
        {
          id: 'memory-1',
          title: 'Family visit',
          date: '1990',
          notes: 'A day together',
          personIds: ['a', 'b'],
          photos: ['memories/visit.jpg'],
        },
      ],
      nodes: tree.nodes.map((person) => ({
        ...person,
        data: {
          ...person.data,
          dateOfBirth: undefined,
          dateOfDeath: undefined,
        },
      })),
    }
    const translations = {
      'timeline.memory.people': 'With {{people}}',
      'timeline.memory.notes': 'Notes: {{notes}}',
      'timeline.event.memory': '{{title}} with {{people}}',
    }
    const testI18n = i18n.cloneInstance({
      lng: 'en',
      forkResourceStore: true,
    })
    Object.entries(translations).forEach(([key, value]) => {
      testI18n.addResource('en', 'translation', key, value)
    })
    render(
      <I18nextProvider i18n={testI18n}>
        <TimelineDialog tree={memoryTree} onClose={vi.fn()} />
      </I18nextProvider>,
    )

    expect(screen.getByText('Family visit')).toBeInTheDocument()
    expect(screen.getByText('With Anna and Jan')).toBeInTheDocument()
    expect(screen.getByText('Notes: A day together')).toBeInTheDocument()
    expect(screen.getByText('1990')).toBeInTheDocument()
    expect(document.querySelectorAll('.photos-gallery__item')).toHaveLength(1)
  })
})
