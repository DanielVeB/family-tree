import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import i18n from './i18n'

const viewModeStorageKey = 'family-tree-view-mode'

describe('view mode preference', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    setViewportWidth(360)
    await i18n.changeLanguage('en')
  })

  afterEach(() => {
    cleanup()
  })

  it('uses the responsive default and updates it on resize when no preference is saved', async () => {
    const user = userEvent.setup()
    render(<App />)
    await startTree(user)

    expect(screen.getByRole('button', { name: 'People' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    setViewportWidth(800)
    fireEvent(window, new Event('resize'))

    expect(screen.getByRole('button', { name: 'Tree' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(window.localStorage.getItem(viewModeStorageKey)).toBeNull()
  })

  it('uses a saved preference and persists a manual change across resize and remount', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem(viewModeStorageKey, 'canvas')
    render(<App />)
    await startTree(user)

    expect(screen.getByRole('button', { name: 'Tree' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await user.click(screen.getByRole('button', { name: 'People' }))
    expect(window.localStorage.getItem(viewModeStorageKey)).toBe('focused')

    setViewportWidth(800)
    fireEvent(window, new Event('resize'))
    expect(screen.getByRole('button', { name: 'People' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    cleanup()
    render(<App />)
    await startTree(user)
    expect(screen.getByRole('button', { name: 'People' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('keeps the tree and selected person when changing view modes', async () => {
    const user = userEvent.setup()
    setViewportWidth(800)
    render(<App />)
    await startTree(user)

    await user.click(screen.getByRole('button', { name: 'Anna' }))
    expect(screen.getByRole('button', { name: 'Anna' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    const viewSwitch = screen.getAllByRole('group', { name: 'Family view' })[0]
    await user.click(within(viewSwitch).getByRole('button', { name: 'People' }))
    await user.click(
      within(screen.getByRole('group', { name: 'Family view' })).getByRole(
        'button',
        { name: 'Tree' },
      ),
    )

    expect(screen.getByRole('button', { name: 'Anna' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByText('Not exported yet')).toBeInTheDocument()
  })

  it('ignores invalid saved values and continues using responsive defaults', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem(viewModeStorageKey, 'invalid')
    render(<App />)
    await startTree(user)

    expect(screen.getByRole('button', { name: 'People' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    setViewportWidth(800)
    fireEvent(window, new Event('resize'))
    expect(screen.getByRole('button', { name: 'Tree' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(window.localStorage.getItem(viewModeStorageKey)).toBe('invalid')
  })
})

async function startTree(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
  await user.type(screen.getByLabelText('First name'), 'Anna')
  await user.click(screen.getByRole('button', { name: 'Create tree' }))
}

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  })
}
