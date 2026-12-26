import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import DriveLinkDialog from './components/DriveLinkDialog'
import i18n from './i18n'
import * as googleDrive from './io/googleDrive'
import * as googleDriveAuth from './io/googleDriveAuth'
import {
  loadRecentDriveFiles,
  recentDriveFilesStorageKey,
} from './io/recentDriveFiles'
import validTreeFile from './io/fixtures/valid-tree.json?raw'

const link = 'https://drive.google.com/file/d/fake-id/view'
const entry = { fileId: 'fake-id', fileName: 'fictional-tree.json', link }

describe('recent Drive file selection', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1200,
    })
    await i18n.changeLanguage('en')
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  function mockDrive() {
    vi.spyOn(googleDriveAuth, 'signInToGoogleDrive').mockResolvedValue({
      accessToken: 'fake-token',
      expiresAt: Date.now() + 60_000,
    })
    return vi
      .spyOn(googleDrive, 'loadTreeFromGoogleDriveLink')
      .mockResolvedValue({
        source: {
          fileId: entry.fileId,
          fileName: entry.fileName,
          canEdit: true,
        },
        tree: JSON.parse(validTreeFile),
      })
  }

  it('focuses the dialog instead of its input on mobile', () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 360,
    })
    render(
      <DriveLinkDialog busy={false} onOpen={() => {}} onCancel={() => {}} />,
    )
    expect(screen.getByRole('dialog')).toHaveFocus()
    expect(
      screen.getByLabelText('Google Drive file or folder link'),
    ).not.toHaveFocus()
  })

  it('avoids focusing the input on a wide touch device', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true })),
    )
    render(
      <DriveLinkDialog busy={false} onOpen={() => {}} onCancel={() => {}} />,
    )
    expect(screen.getByRole('dialog')).toHaveFocus()
  })

  it('focuses the link input on desktop', () => {
    render(
      <DriveLinkDialog busy={false} onOpen={() => {}} onCancel={() => {}} />,
    )
    expect(
      screen.getByLabelText('Google Drive file or folder link'),
    ).toHaveFocus()
  })

  it('hides stored memories when opening a direct JSON file link', async () => {
    const user = userEvent.setup()
    const open = mockDrive()
    open.mockResolvedValue({
      source: { fileId: entry.fileId, fileName: entry.fileName, canEdit: true },
      tree: {
        version: 2,
        photoFolderId: 'old-folder',
        nodes: [
          {
            id: 'a',
            data: {
              firstName: 'Anna',
              dateOfBirth: '1980',
              profilePhoto: 'profile.jpg',
            },
            metaData: { layer: 0, order: 0 },
          },
        ],
        edges: [],
        memories: [
          {
            id: 'm',
            title: 'Fictional memory',
            date: '1990',
            personIds: ['a'],
          },
        ],
      },
    })
    render(<App />)
    await user.click(
      screen.getByRole('button', {
        name: 'Open a tree from a Google Drive link',
      }),
    )
    await user.type(
      screen.getByLabelText('Google Drive file or folder link'),
      link,
    )
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    const person = await screen.findByRole('button', { name: 'Anna' })
    await user.click(person)
    const info = person
      .closest('.person-card')
      ?.querySelector<HTMLButtonElement>('.person-card__control--info')
    if (!info) throw new Error('Missing person info action')
    await user.click(info)
    expect(
      screen.queryByRole('button', { name: 'Photos and memories' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.queryByText('Fictional memory')).not.toBeInTheDocument()
  })

  it('saves a successfully opened link and reopens it after remount', async () => {
    const user = userEvent.setup()
    const open = mockDrive()
    const app = render(<App />)
    await user.click(
      screen.getByRole('button', {
        name: 'Open a tree from a Google Drive link',
      }),
    )
    await user.type(
      screen.getByLabelText('Google Drive file or folder link'),
      link,
    )
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    await screen.findByRole('button', { name: 'Łucja Żółć' })
    expect(loadRecentDriveFiles().files).toEqual([entry])
    app.unmount()

    render(<App />)
    await user.click(
      screen.getByRole('button', {
        name: 'Open a tree from a Google Drive link',
      }),
    )
    await user.click(screen.getByRole('button', { name: entry.fileName }))
    await screen.findByRole('button', { name: 'Łucja Żółć' })
    expect(open).toHaveBeenLastCalledWith(link, 'fake-token')
  })

  it('does not save failed imports or replacement cancellations', async () => {
    const user = userEvent.setup()
    const open = mockDrive()
    open.mockRejectedValueOnce(
      new googleDrive.GoogleDriveError('invalidSchema'),
    )
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    await user.click(
      screen.getByRole('button', {
        name: 'Open a tree from a Google Drive link',
      }),
    )
    await user.type(
      screen.getByLabelText('Google Drive file or folder link'),
      link,
    )
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    await screen.findByText('That JSON file is not a valid family tree.')
    expect(loadRecentDriveFiles().files).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    const confirmation = await screen.findByRole('dialog', {
      name: 'Replace your current tree?',
    })
    expect(loadRecentDriveFiles().files).toEqual([])
    await user.click(
      within(confirmation).getByRole('button', { name: 'Cancel' }),
    )
    expect(loadRecentDriveFiles().files).toEqual([])
    await user.type(
      screen.getByLabelText('Google Drive file or folder link'),
      link,
    )
    expect(
      screen.getByLabelText('Google Drive file or folder link'),
    ).toHaveValue(link)
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    await user.click(
      within(
        await screen.findByRole('dialog', {
          name: 'Replace your current tree?',
        }),
      ).getByRole('button', { name: 'Replace tree' }),
    )
    await screen.findByRole('button', { name: 'Łucja Żółć' })
    expect(loadRecentDriveFiles().files).toEqual([entry])
  })

  it('shows distinct names and disables recent entries while busy', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem(
      recentDriveFilesStorageKey,
      JSON.stringify([
        entry,
        {
          ...entry,
          fileId: 'other-id',
          link: 'https://drive.google.com/file/d/other-id/view',
        },
      ]),
    )
    const onOpen = vi.fn()
    const view = render(
      <DriveLinkDialog busy={false} onOpen={onOpen} onCancel={() => {}} />,
    )
    await user.click(
      screen.getByRole('button', { name: 'fictional-tree.json (other-id)' }),
    )
    expect(onOpen).toHaveBeenCalledWith(
      'https://drive.google.com/file/d/other-id/view',
    )
    view.rerender(<DriveLinkDialog busy onOpen={onOpen} onCancel={() => {}} />)
    expect(
      screen.getByRole('button', { name: 'fictional-tree.json (fake-id)' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Opening…' })).toBeDisabled()
  })

  it('keeps history unchanged when a recent file cannot be opened', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem(
      recentDriveFilesStorageKey,
      JSON.stringify([entry]),
    )
    mockDrive().mockRejectedValue(
      new googleDrive.GoogleDriveError('permissionDenied'),
    )
    render(<App />)
    await user.click(
      screen.getByRole('button', {
        name: 'Open a tree from a Google Drive link',
      }),
    )
    await user.click(screen.getByRole('button', { name: entry.fileName }))
    await screen.findByText(
      'That Drive file or folder could not be opened. Check access and try again.',
    )
    expect(loadRecentDriveFiles().files).toEqual([entry])
  })

  it('shows a translated warning when history cannot be read', async () => {
    await i18n.changeLanguage('pl')
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError')
    })
    render(
      <DriveLinkDialog busy={false} onOpen={() => {}} onCancel={() => {}} />,
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Ostatnie pliki Drive są niedostępne w tej przeglądarce.',
    )
    expect(
      screen.getByLabelText('Link do pliku lub folderu Google Drive'),
    ).toBeEnabled()
  })

  it('opens the tree but warns when storing history fails', async () => {
    const user = userEvent.setup()
    mockDrive()
    render(<App />)
    await user.click(
      screen.getByRole('button', {
        name: 'Open a tree from a Google Drive link',
      }),
    )
    await user.type(
      screen.getByLabelText('Google Drive file or folder link'),
      link,
    )
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    })
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    await screen.findByRole('button', { name: 'Łucja Żółć' })
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Tree opened, but the recent Drive file could not be saved',
      ),
    )
  })
})
