import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TimelineDialog from './TimelineDialog'
import type { FamilyTree } from '../model/tree'
import i18n from '../i18n'

const tree: FamilyTree = {
  version: 1,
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
    [0, 5000, '5 s per slide'],
    [1, 4000, '4 s per slide'],
    [2, 3000, '3 s per slide'],
    [3, 2000, '2 s per slide'],
    [4, 1000, '1 s per slide'],
    [5, 500, '0.5 s per slide'],
  ])('plays at speed setting %i', (index, interval, label) => {
    vi.useFakeTimers()
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    const slider = screen.getByRole('slider', { name: 'Playback speed' })
    fireEvent.change(slider, { target: { value: String(index) } })
    expect(slider).toHaveAttribute('aria-valuetext', label)
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(interval - 1))
    expect(screen.getByText('Birth of Anna')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
  })

  it('updates the interval during playback without stealing slider focus', () => {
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
    const slider = screen.getByRole('slider', { name: 'Playback speed' })
    expect(slider).toHaveAttribute('aria-valuetext', '5 s per slide')
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    act(() => vi.advanceTimersByTime(1000))
    slider.focus()
    fireEvent.change(slider, { target: { value: '5' } })
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(500))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Death of Jan')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(260))
    expect(slider).toHaveFocus()
    act(() => vi.advanceTimersByTime(240))
    act(() => vi.advanceTimersByTime(180))
    expect(screen.getByText('Birth of Ewa')).toBeInTheDocument()
  })

  it('pauses and resumes using the selected interval', () => {
    vi.useFakeTimers()
    render(<TimelineDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.change(screen.getByRole('slider', { name: 'Playback speed' }), {
      target: { value: '4' },
    })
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
    fireEvent.change(screen.getByRole('slider', { name: 'Playback speed' }), {
      target: { value: '5' },
    })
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
    const slider = screen.getByRole('slider', { name: 'Playback speed' })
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
    const slider = screen.getByRole('slider', {
      name: 'Prędkość odtwarzania',
    })
    fireEvent.change(slider, { target: { value: '5' } })
    expect(slider).toHaveAttribute('aria-valuetext', '0,5 s na slajd')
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
})
