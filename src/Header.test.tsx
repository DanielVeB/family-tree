import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import i18n from './i18n'
import * as googleDrive from './io/googleDrive'
import * as googleDriveAuth from './io/googleDriveAuth'
import validTreeFile from './io/fixtures/valid-tree.json?raw'

describe('mobile header', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    window.localStorage.setItem('family-tree-view-mode', 'canvas')
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 360,
    })
    await i18n.changeLanguage('en')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  async function createTree(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
  }

  it('shows local primary actions and puts import, export as, and languages in the menu', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(screen.getByRole('button', { name: 'EN' })).toBeInTheDocument()
    await createTree(user)
    const header = screen.getByRole('banner')
    const switcher = within(header).getByRole('group', { name: 'Family view' })
    expect(
      within(switcher).getByRole('button', { name: 'People' }),
    ).toBeInTheDocument()
    expect(
      within(switcher).getByRole('button', { name: 'Tree' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument()
    const exportButton = screen.getByRole('button', {
      name: 'Export tree as a file',
    })
    expect(exportButton).toHaveClass('export-button--dirty')
    expect(screen.queryByRole('button', { name: 'PL' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Header actions' }))
    const menu = document.getElementById('header-actions-menu')!
    expect(
      within(menu).getByRole('button', { name: 'Import' }),
    ).toBeInTheDocument()
    expect(
      within(menu).getByRole('button', { name: 'Export as…' }),
    ).toBeInTheDocument()
    expect(within(menu).queryByRole('button', { name: 'Timeline' })).toBeNull()
    expect(
      within(menu).queryByRole('button', { name: 'Open Drive link' }),
    ).toBeNull()
    await user.click(within(menu).getByRole('button', { name: 'PL' }))
    expect(screen.getByRole('button', { name: 'Oś czasu' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'PL' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Akcje nagłówka' })).toHaveFocus()
  })

  it('asks before leaving unsaved changes and goes home directly for a clean tree', async () => {
    const user = userEvent.setup()
    render(<App />)
    await createTree(user)
    await user.click(screen.getByRole('button', { name: 'Go to welcome page' }))
    const dialog = screen.getByRole('dialog', { name: 'Leave this tree?' })
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Anna' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Go to welcome page' }))
    await user.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(
      screen.getByRole('heading', { name: 'Your family story starts here' }),
    ).toBeInTheDocument()

    const file = new File([validTreeFile], 'tree.json', {
      type: 'application/json',
    })
    Object.defineProperty(file, 'text', { value: async () => validTreeFile })
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    })
    await screen.findByRole('button', { name: 'Łucja Żółć' })
    await user.click(screen.getByRole('button', { name: 'Go to welcome page' }))
    expect(
      screen.queryByRole('dialog', { name: 'Leave this tree?' }),
    ).toBeNull()
    expect(
      screen.getByRole('heading', { name: 'Your family story starts here' }),
    ).toBeInTheDocument()
  })

  it('opens the timeline, local import picker, and export-as dialog', async () => {
    const user = userEvent.setup()
    render(<App />)
    await createTree(user)
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(
      screen.getByRole('dialog', { name: 'Family timeline' }),
    ).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Close' })[0]!)

    const picker = vi.spyOn(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      'click',
    )
    await user.click(screen.getByRole('button', { name: 'Header actions' }))
    await user.click(screen.getByRole('button', { name: 'Import' }))
    expect(picker).toHaveBeenCalledOnce()

    await user.click(screen.getByRole('button', { name: 'Header actions' }))
    await user.click(screen.getByRole('button', { name: 'Export as…' }))
    expect(
      screen.getByRole('dialog', { name: 'Name your file' }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Export tree as a file' }),
      ).toHaveFocus(),
    )
  })

  it('opens the calendar from the mobile menu and restores focus on close', async () => {
    const user = userEvent.setup()
    render(<App />)
    await createTree(user)
    const menuButton = screen.getByRole('button', { name: 'Header actions' })
    expect(screen.queryByRole('button', { name: 'Calendar' })).toBeNull()
    await user.click(menuButton)
    await user.click(screen.getByRole('button', { name: 'Calendar' }))
    expect(
      screen.getByRole('dialog', { name: 'Family calendar' }),
    ).toBeInTheDocument()
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(menuButton).toHaveFocus())
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument()
  })

  it('opens the calendar beside the timeline on desktop', async () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1280,
    })
    const user = userEvent.setup()
    render(<App />)
    await createTree(user)
    const calendarButton = screen.getByRole('button', { name: 'Calendar' })
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeInTheDocument()
    await user.click(calendarButton)
    expect(
      screen.getByRole('dialog', { name: 'Family calendar' }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(calendarButton).toHaveFocus())
  })

  it('prevents navigating home while an export is in progress', async () => {
    const user = userEvent.setup()
    render(<App />)
    await createTree(user)
    await user.click(
      screen.getByRole('button', { name: 'Export tree as a file' }),
    )
    expect(
      screen.getByRole('button', { name: 'Go to welcome page' }),
    ).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(
      screen.getByRole('button', { name: 'Go to welcome page' }),
    ).toBeEnabled()
  })

  it.each(['download', 'native picker'] as const)(
    'keeps Drive edits unsaved after exporting a local copy via %s until saved to Drive',
    async (exportMethod) => {
      const user = userEvent.setup()
      vi.spyOn(googleDriveAuth, 'signInToGoogleDrive').mockResolvedValue({
        accessToken: 'fake-token',
        expiresAt: Date.now() + 60_000,
      })
      vi.spyOn(googleDrive, 'loadTreeFromGoogleDriveLink').mockResolvedValue({
        source: {
          fileId: 'fake-id',
          fileName: 'fictional-tree.json',
          canEdit: true,
        },
        tree: JSON.parse(validTreeFile),
      })
      const saveToDrive = vi
        .spyOn(googleDrive, 'saveTreeToGoogleDriveFile')
        .mockResolvedValue()
      vi.stubGlobal('URL', {
        createObjectURL: vi.fn(() => 'blob:fictional'),
        revokeObjectURL: vi.fn(),
      })
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
        () => {},
      )
      if (exportMethod === 'native picker') {
        vi.stubGlobal(
          'showSaveFilePicker',
          vi.fn(async () => ({
            name: 'fictional-copy.json',
            createWritable: async () => ({
              write: async () => {},
              close: async () => {},
            }),
          })),
        )
      }
      render(<App />)
      await user.click(
        screen.getByRole('button', {
          name: 'Open a tree from a Google Drive link',
        }),
      )
      await user.type(
        screen.getByLabelText('Google Drive file or folder link'),
        'https://drive.google.com/file/d/fake-id/view',
      )
      await user.click(screen.getByRole('button', { name: 'Open link' }))
      await screen.findByRole('button', { name: 'Łucja Żółć' })
      const saveButton = screen.getByRole('button', {
        name: 'Save this tree back to Google Drive',
      })
      expect(saveButton).not.toHaveClass('export-button--dirty')
      await user.click(screen.getByRole('button', { name: 'Łucja Żółć' }))
      await user.click(screen.getByRole('button', { name: 'Add child' }))
      await user.type(screen.getByLabelText('First name'), 'Mia')
      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(saveButton).toHaveClass('export-button--dirty')
      expect(saveButton).toHaveAccessibleDescription(
        'Changes not saved to Google Drive',
      )

      await user.click(screen.getByRole('button', { name: 'Header actions' }))
      const menu = document.getElementById('header-actions-menu')!
      expect(
        within(menu).getByRole('button', { name: 'Open Drive link' }),
      ).toBeInTheDocument()
      expect(within(menu).queryByRole('button', { name: 'Import' })).toBeNull()
      await user.click(
        within(menu).getByRole('button', { name: 'Export local copy as…' }),
      )
      if (exportMethod === 'download') {
        await user.click(screen.getByRole('button', { name: 'Export' }))
      } else {
        await waitFor(() =>
          expect(screen.getByRole('status')).toHaveTextContent(
            'fictional-copy.json',
          ),
        )
      }
      expect(saveButton).toHaveClass('export-button--dirty')
      const beforeUnload = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(beforeUnload)
      expect(beforeUnload.defaultPrevented).toBe(true)

      await user.click(saveButton)
      await waitFor(() => expect(saveToDrive).toHaveBeenCalledOnce())
      await waitFor(() =>
        expect(saveButton).not.toHaveClass('export-button--dirty'),
      )
      await user.click(screen.getByRole('button', { name: 'Header actions' }))
      await user.click(screen.getByRole('button', { name: 'Open Drive link' }))
      expect(
        screen.getByRole('dialog', { name: 'Open from Google Drive' }),
      ).toBeInTheDocument()
    },
  )

  it('switches header layouts on resize without leaving the menu open', async () => {
    const user = userEvent.setup()
    render(<App />)
    await createTree(user)
    await user.click(screen.getByRole('button', { name: 'Header actions' }))
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1024,
    })
    fireEvent(window, new Event('resize'))
    expect(screen.queryByRole('button', { name: 'Header actions' })).toBeNull()
    expect(screen.getByRole('button', { name: 'PL' })).toBeInTheDocument()
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 360,
    })
    fireEvent(window, new Event('resize'))
    expect(
      screen.getByRole('button', { name: 'Header actions' }),
    ).toHaveAttribute('aria-expanded', 'false')
  })
})
