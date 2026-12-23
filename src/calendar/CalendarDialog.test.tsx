import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../i18n'
import type { FamilyTree } from '../model/tree'
import CalendarDialog from './CalendarDialog'

const tree: FamilyTree = {
  version: 1,
  nodes: [
    {
      id: 'a',
      data: {
        firstName: 'Anna',
        lastName: 'Testowa',
        dateOfBirth: '2000-02-29',
      },
      metaData: { layer: 0, order: 0 },
    },
    {
      id: 'b',
      data: {
        firstName: 'Jan',
        lastName: 'Przykładowy',
        dateOfBirth: '1950-02-28',
        dateOfDeath: '2020-02-20',
      },
      metaData: { layer: 0, order: 1 },
    },
    {
      id: 'c',
      data: {
        firstName: 'Ewa',
        lastName: 'Testowa',
        dateOfBirth: '1990-03-01',
      },
      metaData: { layer: 0, order: 2 },
    },
    {
      id: 'd',
      data: { firstName: 'Ala', dateOfBirth: '1990-02' },
      metaData: { layer: 0, order: 3 },
    },
  ],
  edges: [
    { from: 'a', to: 'c', type: 'marriage', dateOfMarriage: '2022-02-28' },
  ],
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2025, 1, 28, 12))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('CalendarDialog', () => {
  it('shows selected events, complete original dates, leap adjustments and relative lists', () => {
    render(<CalendarDialog tree={tree} onClose={vi.fn()} />)
    const selected = screen.getByRole('heading', {
      name: 'Events on February 28, 2025',
    }).parentElement!
    expect(
      within(selected).getByText('Birthday of Anna Testowa'),
    ).toBeInTheDocument()
    expect(
      within(selected).getByText('Remembering the birth of Jan Przykładowy'),
    ).toBeInTheDocument()
    expect(
      within(selected).getByText(
        'Wedding anniversary of Anna Testowa and Ewa Testowa',
      ),
    ).toBeInTheDocument()
    expect(
      within(selected).getByText('Original date: February 29, 2000'),
    ).toBeInTheDocument()
    expect(
      within(selected).getByText('Age on this birthday: 25', { exact: false }),
    ).toBeInTheDocument()
    expect(
      within(selected).getByText(/Observed on February 28 in a non-leap year/),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Birthday of Ala/)).not.toBeInTheDocument()
    const upcoming = screen.getByRole('heading', {
      name: 'Today and the next 30 days',
    }).parentElement!
    expect(
      within(upcoming).getByText(/March 1, 2025 · In 1 day/),
    ).toBeInTheDocument()
    const recent = screen.getByRole('heading', {
      name: 'Previous 14 days',
    }).parentElement!
    expect(
      within(recent).getByText(/February 20, 2025 · 8 days ago/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'February 28, 2025, has events' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('navigates across years and selects days without retaining the old selection', () => {
    render(<CalendarDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(
      screen.getByRole('heading', { name: 'March 2025' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Select a day to see its events'),
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'March 1, 2025, has events' }),
    )
    expect(
      screen.getByRole('heading', { name: 'Events on March 1, 2025' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'March 2, 2025' }))
    expect(screen.getByText('No events on this day.')).toBeInTheDocument()
    for (let index = 0; index < 3; index += 1)
      fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(
      screen.getByRole('heading', { name: 'December 2024' }),
    ).toBeInTheDocument()
  })

  it('traps focus, closes with Escape, and restores the opener', () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const close = vi.fn()
    const { unmount } = render(<CalendarDialog tree={tree} onClose={close} />)
    const dialog = screen.getByRole('dialog')
    expect(
      screen.getByRole('heading', { name: 'Family calendar' }),
    ).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(
      screen.getByRole('button', { name: 'February 28, 2025, has events' }),
    ).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(close).toHaveBeenCalledOnce()
    unmount()
    expect(opener).toHaveFocus()
    opener.remove()
  })

  it('refreshes at midnight and on focus without changing browsing or selection', () => {
    render(<CalendarDialog tree={tree} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    fireEvent.click(screen.getByRole('button', { name: 'March 2, 2025' }))
    act(() => vi.advanceTimersByTime(12 * 60 * 60 * 1000))
    expect(
      screen.getByRole('heading', { name: 'Events on March 2, 2025' }),
    ).toBeInTheDocument()
    const upcoming = screen.getByRole('heading', {
      name: 'Today and the next 30 days',
    }).parentElement!
    expect(
      within(upcoming).getByText(/March 1, 2025 · Today/),
    ).toBeInTheDocument()
    vi.setSystemTime(new Date(2025, 2, 2, 12))
    fireEvent.focus(window)
    expect(
      screen.getByRole('heading', { name: 'Events on March 2, 2025' }),
    ).toBeInTheDocument()
    const recent = screen.getByRole('heading', {
      name: 'Previous 14 days',
    }).parentElement!
    expect(
      within(recent).getByText(/March 1, 2025 · 1 day ago/),
    ).toBeInTheDocument()
    vi.setSystemTime(new Date(2025, 2, 3, 12))
    fireEvent(document, new Event('visibilitychange'))
    expect(
      within(recent).getByText(/March 1, 2025 · 2 days ago/),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Events on March 2, 2025' }),
    ).toBeInTheDocument()
  })

  it('uses February 29 in a leap year and omits a zero-year count', () => {
    vi.setSystemTime(new Date(2024, 1, 29, 12))
    const newTree: FamilyTree = {
      version: 1,
      nodes: [
        {
          id: 'new',
          data: { firstName: 'Ada', dateOfBirth: '2024-02-29' },
          metaData: { layer: 0, order: 0 },
        },
      ],
      edges: [],
    }
    render(<CalendarDialog tree={newTree} onClose={vi.fn()} />)
    const selected = screen.getByRole('heading', {
      name: 'Events on February 29, 2024',
    }).parentElement!
    expect(within(selected).getByText('Birth of Ada')).toBeInTheDocument()
    expect(
      within(selected).getByText('Original date: February 29, 2024'),
    ).toBeInTheDocument()
    expect(
      within(selected).queryByText(/Age on this birthday/),
    ).not.toBeInTheDocument()
    expect(
      within(selected).queryByText(/non-leap year/),
    ).not.toBeInTheDocument()
  })

  it('describes deaths and weddings as events in their original year', () => {
    const newTree: FamilyTree = {
      version: 1,
      nodes: [
        {
          id: 'a',
          data: { firstName: 'Anna', dateOfDeath: '2025-02-28' },
          metaData: { layer: 0, order: 0 },
        },
        {
          id: 'b',
          data: { firstName: 'Jan' },
          metaData: { layer: 0, order: 1 },
        },
      ],
      edges: [
        { type: 'marriage', from: 'a', to: 'b', dateOfMarriage: '2025-02-28' },
      ],
    }
    render(<CalendarDialog tree={newTree} onClose={vi.fn()} />)
    const selected = screen.getByRole('heading', {
      name: 'Events on February 28, 2025',
    }).parentElement!
    expect(within(selected).getByText('Death of Anna')).toBeInTheDocument()
    expect(
      within(selected).getByText('Anna and Jan married'),
    ).toBeInTheDocument()
    expect(within(selected).queryByText(/anniversary/i)).not.toBeInTheDocument()
  })

  it('updates dates and text when the language changes', async () => {
    render(<CalendarDialog tree={tree} onClose={vi.fn()} />)
    await act(async () => {
      await i18n.changeLanguage('pl')
    })
    expect(
      screen.getByRole('heading', { name: 'Kalendarz rodzinny' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'luty 2025' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByText(/Pierwotna data: 29 lutego 2000/).length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByText(/Za 1 dzień/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Zamknij' }))
  })
})
