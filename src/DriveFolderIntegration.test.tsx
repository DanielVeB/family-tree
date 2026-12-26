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
import i18n from './i18n'
import * as drive from './io/googleDrive'
import * as auth from './io/googleDriveAuth'
import * as folders from './io/googleDriveFolder'
import * as photos from './io/googleDrivePhotos'
import { loadRecentDriveFiles } from './io/recentDriveFiles'

const link = 'https://drive.google.com/drive/folders/fictional-folder'
const treeFile = {
  id: 'fictional-tree',
  name: 'tree.json',
  mimeType: 'application/json',
  canEdit: true,
  link: 'https://drive.google.com/file/d/fictional-tree/view',
}
const folder = {
  folderId: 'fictional-folder',
  folderName: 'Fictional folder',
  canAddChildren: true,
  treeFile,
}
const tree = {
  version: 2 as const,
  photoFolderId: 'old-folder',
  nodes: [
    {
      id: 'person',
      data: { firstName: 'Anna' },
      metaData: { layer: 0, order: 0 },
    },
  ],
  edges: [],
  memories: [
    {
      id: 'memory',
      title: 'Fictional journey',
      date: '2001',
      personIds: ['person'],
      notes: 'Fictional note',
    },
  ],
}

describe('folder-backed trees', () => {
  beforeEach(async () => {
    localStorage.clear()
    localStorage.setItem('family-tree-view-mode', 'canvas')
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1200,
    })
    await i18n.changeLanguage('en')
    vi.spyOn(auth, 'signInToGoogleDrive').mockResolvedValue({
      accessToken: 'fictional-token',
      expiresAt: Date.now() + 60_000,
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  async function submitFolder(user: ReturnType<typeof userEvent.setup>) {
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
  }

  async function openPerson(user: ReturnType<typeof userEvent.setup>) {
    const person = await screen.findByRole('button', { name: 'Anna' })
    await user.click(person)
    const info = person
      .closest('.person-card')
      ?.querySelector<HTMLButtonElement>('.person-card__control--info')
    if (!info) throw new Error('Missing person info action')
    await user.click(info)
    await user.click(
      screen.getByRole('button', { name: 'Photos and memories' }),
    )
  }

  it('creates an empty tree only after confirmation and preserves the folder source', async () => {
    const user = userEvent.setup()
    vi.spyOn(folders, 'inspectGoogleDriveFolder').mockResolvedValue({
      ...folder,
      treeFile: null,
    })
    const create = vi
      .spyOn(folders, 'createEmptyTreeInGoogleDriveFolder')
      .mockResolvedValue({
        treeFile,
        tree: { version: 1, nodes: [], edges: [] },
      })
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Previous')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    await submitFolder(user)
    const confirm = await screen.findByRole('dialog', {
      name: 'Replace your current tree?',
    })
    expect(create).not.toHaveBeenCalled()
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(create).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeInTheDocument()
    await user.type(
      screen.getByLabelText('Google Drive file or folder link'),
      link,
    )
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    await user.click(
      within(
        await screen.findByRole('dialog', {
          name: 'Replace your current tree?',
        }),
      ).getByRole('button', { name: 'Replace tree' }),
    )
    await screen.findByText(/Connected folder: Fictional folder/)
    expect(create).toHaveBeenCalledWith('fictional-folder', 'fictional-token')
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    await openPerson(user)
    expect(
      screen.getByRole('dialog', { name: 'Photos and memories' }),
    ).toBeInTheDocument()
    expect(loadRecentDriveFiles().files[0]?.link).toBe(link)
  })

  it('reports multiple JSON files without replacing the current tree', async () => {
    const user = userEvent.setup()
    vi.spyOn(folders, 'inspectGoogleDriveFolder').mockRejectedValue(
      new folders.GoogleDriveFolderError('multipleJsonFiles'),
    )
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Previous')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    await submitFolder(user)
    expect(
      await screen.findByText(/more than one JSON file/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeInTheDocument()
  })

  it('uploads to the selected folder and stores the returned relative path', async () => {
    const user = userEvent.setup()
    vi.spyOn(folders, 'inspectGoogleDriveFolder').mockResolvedValue(folder)
    vi.spyOn(drive, 'loadTreeFromGoogleDriveLink').mockResolvedValue({
      source: { fileId: treeFile.id, fileName: treeFile.name, canEdit: true },
      tree,
    })
    const upload = vi
      .spyOn(folders, 'uploadGoogleDriveFolderImage')
      .mockResolvedValue('fictional-photo.png')
    const loadPhoto = vi
      .spyOn(photos, 'loadGoogleDrivePhoto')
      .mockRejectedValue(new photos.GoogleDrivePhotoError('pathNotFound'))
    const save = vi
      .spyOn(drive, 'saveTreeToGoogleDriveFile')
      .mockResolvedValue()
    render(<App />)
    await submitFolder(user)
    await openPerson(user)
    const dialog = screen.getByRole('dialog', { name: 'Photos and memories' })
    expect(within(dialog).getByText('Fictional journey')).toBeInTheDocument()
    const file = new File(['fictional'], 'image.png', { type: 'image/png' })
    await user.upload(
      within(dialog).getAllByLabelText('Upload photo')[0]!,
      file,
    )
    await waitFor(() =>
      expect(upload).toHaveBeenCalledWith(
        'fictional-folder',
        file,
        'fictional-token',
      ),
    )
    expect(within(dialog).getByLabelText('Profile photo path')).toHaveValue(
      'fictional-photo.png',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Save photos' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(loadPhoto).toHaveBeenCalledWith(
        'fictional-folder',
        'fictional-photo.png',
        'fictional-token',
        expect.any(Function),
        expect.any(AbortSignal),
      ),
    )
    await user.click(
      screen.getByRole('button', { name: /save.*google drive/i }),
    )
    await waitFor(() => expect(save).toHaveBeenCalled())
    const saved = JSON.parse(save.mock.calls[0]![2])
    expect(saved.photoFolderId).toBe('old-folder')
    expect(saved.nodes[0].data.profilePhoto).toBe('fictional-photo.png')
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByText('Fictional journey')).toBeInTheDocument()
  })

  it('lets read-only folder viewers see memories without upload or save controls', async () => {
    const user = userEvent.setup()
    vi.spyOn(folders, 'inspectGoogleDriveFolder').mockResolvedValue({
      ...folder,
      canAddChildren: false,
    })
    vi.spyOn(drive, 'loadTreeFromGoogleDriveLink').mockResolvedValue({
      source: { fileId: treeFile.id, fileName: treeFile.name, canEdit: false },
      tree,
    })
    render(<App />)
    await submitFolder(user)
    await openPerson(user)
    const dialog = screen.getByRole('dialog', { name: 'Photos and memories' })
    expect(within(dialog).getByText('Fictional journey')).toBeInTheDocument()
    expect(within(dialog).getByText('Fictional note')).toBeInTheDocument()
    expect(
      within(dialog).queryByLabelText('Upload photo'),
    ).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole('button', { name: 'Add memory' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /save.*google drive/i }),
    ).toBeDisabled()
  })
})
