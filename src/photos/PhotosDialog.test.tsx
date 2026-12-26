import { useState } from 'react'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import type { FamilyTree } from '../model/tree'
import PhotosDialog from './PhotosDialog'

const sample: FamilyTree = {
  version: 2,
  nodes: [
    {
      id: 'a',
      data: { firstName: 'Anna', lastName: 'Testowa' },
      metaData: { layer: 0, order: 0 },
    },
    {
      id: 'b',
      data: { firstName: 'Jan', lastName: 'Przykładowy' },
      metaData: { layer: 0, order: 1 },
    },
  ],
  edges: [{ from: 'a', to: 'b', type: 'marriage' }],
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Harness({
  initial = sample,
  personId = 'a',
  canUpload = true,
  canEdit = true,
  onUpload = async (file: File) => `uploaded/${file.name}`,
}: {
  initial?: FamilyTree
  personId?: string
  canUpload?: boolean
  canEdit?: boolean
  onUpload?: (file: File) => Promise<string>
}) {
  const [tree, setTree] = useState(initial)
  return (
    <>
      <PhotosDialog
        tree={tree}
        initialPersonId={personId}
        onChange={setTree}
        onClose={() => {}}
        canUpload={canUpload}
        onUpload={onUpload}
        canEdit={canEdit}
      />
      <output data-testid="tree">{JSON.stringify(tree)}</output>
    </>
  )
}

function savedTree(): FamilyTree {
  return JSON.parse(
    screen.getByTestId('tree').textContent ?? '{}',
  ) as FamilyTree
}

describe('PhotosDialog', () => {
  it('uploads photos into each exact path slot and saves those relative paths', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(
      screen.queryByLabelText('Google Drive photo folder link'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Connect to Google Drive' }),
    ).not.toBeInTheDocument()

    await user.upload(
      screen.getAllByLabelText('Upload photo')[0]!,
      new File(['profile'], 'profile.png', { type: 'image/png' }),
    )
    expect(screen.getByLabelText('Profile photo path')).toHaveValue(
      'uploaded/profile.png',
    )

    const birth = screen.getByRole('group', { name: 'Birth photo paths' })
    expect(within(birth).getAllByLabelText('Upload photo')).toHaveLength(3)
    await user.upload(
      within(birth).getAllByLabelText('Upload photo')[1]!,
      new File(['birth'], 'birth.jpg', { type: 'image/jpeg' }),
    )
    expect(within(birth).getByLabelText('Photo path 2')).toHaveValue(
      'uploaded/birth.jpg',
    )
    await user.click(screen.getByRole('button', { name: 'Save photos' }))
    expect(savedTree().nodes[0]?.data).toMatchObject({
      profilePhoto: 'uploaded/profile.png',
      birthPhotos: ['uploaded/birth.jpg'],
    })

    const wedding = screen.getByRole('group', {
      name: 'Wedding photos with Jan Przykładowy',
    })
    await user.upload(
      within(wedding).getAllByLabelText('Upload photo')[2]!,
      new File(['wedding'], 'wedding.webp', { type: 'image/webp' }),
    )
    expect(within(wedding).getByLabelText('Photo path 3')).toHaveValue(
      'uploaded/wedding.webp',
    )
    await user.click(
      screen.getByRole('button', { name: 'Save wedding photos' }),
    )
    expect(savedTree().edges[0]?.photos).toEqual(['uploaded/wedding.webp'])

    await user.click(screen.getByRole('button', { name: 'Add memory' }))
    const memoryPaths = screen.getByRole('group', {
      name: 'Memory photo paths',
    })
    await user.upload(
      within(memoryPaths).getAllByLabelText('Upload photo')[0]!,
      new File(['memory'], 'memory.gif', { type: 'image/gif' }),
    )
    expect(within(memoryPaths).getByLabelText('Photo path 1')).toHaveValue(
      'uploaded/memory.gif',
    )
    await user.type(screen.getByLabelText('Title'), 'Fictional gathering')
    await user.type(screen.getByLabelText('Date'), '2001-03-04')
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    expect(savedTree().memories?.[0]?.photos).toEqual(['uploaded/memory.gif'])
  })

  it('keeps entered paths after an upload error and rejects unsupported file types', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const onUpload = vi.fn().mockRejectedValue(new Error('Drive unavailable'))
    render(<Harness onUpload={onUpload} />)

    const profile = screen.getByLabelText('Profile photo path')
    await user.type(profile, 'existing/profile.png')
    await user.upload(
      screen.getAllByLabelText('Upload photo')[0]!,
      new File(['bad'], 'profile.txt', { type: 'text/plain' }),
    )
    expect(onUpload).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose a JPEG, PNG, GIF or WebP image.',
    )

    await user.upload(
      screen.getAllByLabelText('Upload photo')[0]!,
      new File(['valid'], 'new.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not upload the photo.',
    )
    expect(profile).toHaveValue('existing/profile.png')
  })

  it('disables save and upload controls until the upload resolves', async () => {
    const user = userEvent.setup()
    let finishUpload!: (path: string) => void
    const onUpload = vi.fn(
      () => new Promise<string>((resolve) => (finishUpload = resolve)),
    )
    render(<Harness onUpload={onUpload} />)
    await user.upload(
      screen.getAllByLabelText('Upload photo')[0]!,
      new File(['profile'], 'profile.png', { type: 'image/png' }),
    )

    expect(screen.getByRole('button', { name: 'Save photos' })).toBeDisabled()
    document
      .querySelectorAll('input[type="file"]')
      .forEach((input) => expect(input).toBeDisabled())
    expect(screen.getAllByText('Uploading photo…').length).toBeGreaterThan(0)
    finishUpload('uploaded/profile.png')
    await waitFor(() =>
      expect(screen.getByLabelText('Profile photo path')).toHaveValue(
        'uploaded/profile.png',
      ),
    )
    expect(screen.getByRole('button', { name: 'Save photos' })).toBeEnabled()
  })

  it('shows memory details and photos without editor controls in read-only mode', () => {
    const readOnlyTree: FamilyTree = {
      ...sample,
      memories: [
        {
          id: 'memory-1',
          title: 'Fictional reunion',
          date: '2000-02-29',
          notes: 'A made-up family gathering.',
          personIds: ['a'],
          photos: ['reunion/photo.jpg'],
        },
      ],
    }
    render(<Harness initial={readOnlyTree} canEdit={false} canUpload={false} />)

    expect(screen.getByText('Fictional reunion')).toBeInTheDocument()
    expect(screen.getByText('2000-02-29')).toHaveAttribute(
      'datetime',
      '2000-02-29',
    )
    expect(screen.getByText('A made-up family gathering.')).toBeInTheDocument()
    expect(screen.getByText('Photo unavailable')).toBeInTheDocument()
    expect(
      screen.getByText(/You can view these memories and photos/),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Add memory' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByLabelText('Profile photo path'),
    ).not.toBeInTheDocument()
  })

  it('validates, creates, edits from another member, and confirms deletion of a memory', async () => {
    const user = userEvent.setup()
    const pending = new Map<number, FrameRequestCallback>()
    let frameId = 0
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frameId += 1
      pending.set(frameId, callback)
      return frameId
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      pending.delete(id)
    })
    const { unmount } = render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Add memory' }))
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    expect(screen.getByRole('alert')).toHaveTextContent('valid date')
    await user.type(screen.getByLabelText('Title'), 'Fictional holiday')
    await user.type(screen.getByLabelText('Date'), '2000-02-29')
    await user.click(screen.getByRole('checkbox', { name: 'Jan Przykładowy' }))
    const paths = screen.getByRole('group', { name: 'Memory photo paths' })
    await user.type(within(paths).getByLabelText('Photo path 1'), '../bad.jpg')
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await user.clear(within(paths).getByLabelText('Photo path 1'))
    await user.type(
      within(paths).getByLabelText('Photo path 1'),
      'holiday/a.jpg',
    )
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    const saved = savedTree()
    expect(saved.memories?.[0]).toMatchObject({
      title: 'Fictional holiday',
      personIds: ['a', 'b'],
      photos: ['holiday/a.jpg'],
    })
    unmount()

    render(<Harness initial={saved} personId="b" />)
    await user.click(
      screen.getByRole('button', { name: 'Edit memory Fictional holiday' }),
    )
    await user.clear(screen.getByLabelText('Title'))
    await user.type(screen.getByLabelText('Title'), 'Fictional journey')
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    expect(savedTree().memories?.[0]?.id).toBe(saved.memories?.[0]?.id)
    await user.click(
      screen.getByRole('button', { name: 'Delete memory Fictional journey' }),
    )
    pending.forEach((callback) => callback(0))
    const confirm = screen.getByRole('alertdialog')
    expect(
      within(confirm).getByRole('button', { name: 'Cancel' }),
    ).toHaveFocus()
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }))
    expect(savedTree().memories).toEqual([])
  })

  it('traps focus, handles Escape, and restores the opener', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const { unmount } = render(
      <PhotosDialog
        tree={sample}
        initialPersonId="a"
        onChange={() => {}}
        onClose={onClose}
        canUpload={false}
        onUpload={async () => 'unused/photo.png'}
        canEdit
      />,
    )
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    expect(
      screen.queryByRole('button', { name: 'Connect to Google Drive' }),
    ).not.toBeInTheDocument()
    screen.getByRole('button', { name: 'Close' }).focus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Add memory' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledOnce()
    unmount()
    expect(opener).toHaveFocus()
    opener.remove()
  })
})
