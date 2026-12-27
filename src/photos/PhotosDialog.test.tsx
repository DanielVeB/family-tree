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
  it('automatically saves uploaded photos across each collection', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    expect(
      screen.queryByLabelText('Google Drive photo folder link'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Connect to Google Drive' }),
    ).not.toBeInTheDocument()

    const profile = screen.getByRole('group', { name: 'Profile photo' })
    await user.upload(
      within(profile).getByLabelText('Add photo: Profile photo', {
        selector: 'input',
      }),
      new File(['profile'], 'profile.png', { type: 'image/png' }),
    )
    expect(within(profile).getByText('1 / 1 photo')).toBeInTheDocument()
    expect(savedTree().nodes[0]?.data.profilePhoto).toBe('uploaded/profile.png')
    expect(
      within(profile).queryByRole('button', {
        name: 'Add photo: Profile photo',
      }),
    ).not.toBeInTheDocument()

    const birth = screen.getByRole('group', { name: 'Birth photos' })
    await user.upload(
      within(birth).getByLabelText('Add photo: Birth photos', {
        selector: 'input',
      }),
      new File(['birth'], 'birth.jpg', { type: 'image/jpeg' }),
    )
    expect(within(birth).getByText('1 / 3 photo')).toBeInTheDocument()
    expect(savedTree().nodes[0]?.data).toMatchObject({
      profilePhoto: 'uploaded/profile.png',
      birthPhotos: ['uploaded/birth.jpg'],
    })

    const wedding = screen.getByRole('group', {
      name: 'Wedding photos with Jan Przykładowy',
    })
    await user.upload(
      within(wedding).getByLabelText(
        'Add photo: Wedding photos with Jan Przykładowy',
        { selector: 'input' },
      ),
      new File(['wedding'], 'wedding.webp', { type: 'image/webp' }),
    )
    expect(within(wedding).getByText('1 / 3 photo')).toBeInTheDocument()
    expect(savedTree().edges[0]?.photos).toEqual(['uploaded/wedding.webp'])

    await user.click(screen.getByRole('button', { name: 'Add memory' }))
    await user.type(screen.getByLabelText('Title'), 'Fictional gathering')
    await user.type(screen.getByLabelText('Date'), '2001-03-04')
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    await user.upload(
      screen.getByLabelText('Add photo: Photos for Fictional gathering', {
        selector: 'input',
      }),
      new File(['memory'], 'memory.gif', { type: 'image/gif' }),
    )
    expect(savedTree().memories?.[0]?.photos).toEqual(['uploaded/memory.gif'])
    expect(
      screen.queryByRole('button', { name: 'Save photos' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Save wedding photos' }),
    ).not.toBeInTheDocument()
  })

  it('keeps existing photos after an upload error and rejects unsupported file types', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const onUpload = vi.fn().mockRejectedValue(new Error('Drive unavailable'))
    const initial: FamilyTree = {
      ...sample,
      nodes: [
        {
          ...sample.nodes[0]!,
          data: {
            ...sample.nodes[0]!.data,
            birthPhotos: ['existing/photo.png'],
          },
        },
        sample.nodes[1]!,
      ],
    }
    render(<Harness initial={initial} onUpload={onUpload} />)
    const birth = screen.getByRole('group', { name: 'Birth photos' })
    const input = within(birth).getByLabelText('Add photo: Birth photos', {
      selector: 'input',
    })
    await user.upload(
      input,
      new File(['bad'], 'profile.txt', { type: 'text/plain' }),
    )
    expect(onUpload).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose a JPEG, PNG, GIF or WebP image.',
    )

    await user.upload(
      input,
      new File(['valid'], 'new.png', { type: 'image/png' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not upload the photo.',
    )
    expect(within(birth).getByText('1 / 3 photo')).toBeInTheDocument()
  })

  it('immediately removes profile, birth, and wedding references without affecting other photos', async () => {
    const user = userEvent.setup()
    const initial: FamilyTree = {
      ...sample,
      nodes: [
        {
          ...sample.nodes[0]!,
          data: {
            ...sample.nodes[0]!.data,
            profilePhoto: 'profile.jpg',
            birthPhotos: ['birth.jpg'],
          },
        },
        sample.nodes[1]!,
      ],
      edges: [
        { from: 'a', to: 'b', type: 'marriage', photos: ['wedding.jpg'] },
      ],
    }
    render(<Harness initial={initial} />)

    await user.click(
      screen.getByRole('button', { name: 'Remove photo 1: Profile photo' }),
    )
    expect(savedTree().nodes[0]?.data.profilePhoto).toBeUndefined()
    expect(savedTree().nodes[0]?.data.birthPhotos).toEqual(['birth.jpg'])
    await user.click(
      screen.getByRole('button', { name: 'Remove photo 1: Birth photos' }),
    )
    expect(savedTree().nodes[0]?.data.birthPhotos).toBeUndefined()
    expect(savedTree().edges[0]?.photos).toEqual(['wedding.jpg'])
    await user.click(
      screen.getByRole('button', {
        name: 'Remove photo 1: Wedding photos with Jan Przykładowy',
      }),
    )
    expect(savedTree().edges[0]?.photos).toBeUndefined()
  })

  it('preserves the current tree if an uploaded path cannot be saved', async () => {
    const user = userEvent.setup()
    render(<Harness onUpload={async () => '../invalid.png'} />)
    await user.upload(
      screen.getByLabelText('Add photo: Profile photo', { selector: 'input' }),
      new File(['profile'], 'profile.png', { type: 'image/png' }),
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not save these photos',
    )
    expect(savedTree().nodes[0]?.data.profilePhoto).toBeUndefined()
    expect(
      screen.getByRole('button', { name: 'Add photo: Profile photo' }),
    ).toBeEnabled()
  })

  it('preserves unrelated tree changes made while a photo uploads', async () => {
    const user = userEvent.setup()
    let finishUpload!: (path: string) => void
    const onUpload = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finishUpload = resolve
        }),
    )
    const onChange = vi.fn()
    const onClose = vi.fn()
    const props = {
      tree: sample,
      initialPersonId: 'a',
      onChange,
      onClose,
      canUpload: true,
      onUpload,
      canEdit: true,
    }
    const { rerender } = render(<PhotosDialog {...props} />)
    await user.upload(
      screen.getByLabelText('Add photo: Profile photo', { selector: 'input' }),
      new File(['profile'], 'profile.png', { type: 'image/png' }),
    )
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    const changed: FamilyTree = {
      ...sample,
      nodes: [
        {
          ...sample.nodes[0]!,
          data: {
            ...sample.nodes[0]!.data,
            birthPhotos: ['existing/birth.jpg'],
          },
        },
        sample.nodes[1]!,
      ],
    }
    rerender(<PhotosDialog {...props} tree={changed} />)
    finishUpload('uploaded/profile.png')
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const result = onChange.mock.calls[0]![0] as FamilyTree
    expect(result.nodes[0]?.data).toMatchObject({
      profilePhoto: 'uploaded/profile.png',
      birthPhotos: ['existing/birth.jpg'],
    })
  })

  it('keeps the dialog open and disables upload controls until the upload resolves', async () => {
    const user = userEvent.setup()
    let finishUpload!: (path: string) => void
    const onUpload = vi.fn(
      () => new Promise<string>((resolve) => (finishUpload = resolve)),
    )
    render(<Harness onUpload={onUpload} />)
    await user.upload(
      screen.getByLabelText('Add photo: Profile photo', { selector: 'input' }),
      new File(['profile'], 'profile.png', { type: 'image/png' }),
    )

    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled()
    document
      .querySelectorAll('input[type="file"]')
      .forEach((input) => expect(input).toBeDisabled())
    expect(screen.getByText('Uploading photo…')).toHaveAttribute(
      'role',
      'status',
    )
    finishUpload('uploaded/profile.png')
    await waitFor(() =>
      expect(screen.getByText('1 / 1 photo')).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled()
    expect(savedTree().nodes[0]?.data.profilePhoto).toBe('uploaded/profile.png')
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
    expect(screen.getByText('Feb 29, 2000')).toHaveAttribute(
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
      screen.queryByRole('button', { name: /Add photo:/ }),
    ).not.toBeInTheDocument()
  })

  it('updates memory photos directly, enforces the limit, and allows removal and re-addition', async () => {
    const user = userEvent.setup()
    const initial: FamilyTree = {
      ...sample,
      memories: [
        {
          id: 'memory-1',
          title: 'Fictional reunion',
          date: '2000',
          notes: 'A fictional note',
          personIds: ['a', 'b'],
          photos: ['existing/one.jpg', 'existing/two.jpg'],
        },
      ],
    }
    render(<Harness initial={initial} />)
    const group = screen.getByRole('group', {
      name: 'Photos for Fictional reunion',
    })
    await user.upload(
      within(group).getByLabelText('Add photo: Photos for Fictional reunion', {
        selector: 'input',
      }),
      new File(['image'], 'three.jpg', { type: 'image/jpeg' }),
    )
    expect(savedTree().memories?.[0]).toMatchObject({
      notes: 'A fictional note',
      personIds: ['a', 'b'],
      photos: ['existing/one.jpg', 'existing/two.jpg', 'uploaded/three.jpg'],
    })
    expect(
      within(group).queryByRole('button', { name: /Add photo:/ }),
    ).not.toBeInTheDocument()
    await user.click(
      within(group).getByRole('button', {
        name: 'Remove photo 1: Photos for Fictional reunion',
      }),
    )
    expect(savedTree().memories?.[0]?.photos).toEqual([
      'existing/two.jpg',
      'uploaded/three.jpg',
    ])
    await user.upload(
      within(group).getByLabelText('Add photo: Photos for Fictional reunion', {
        selector: 'input',
      }),
      new File(['image'], 'four.png', { type: 'image/png' }),
    )
    expect(savedTree().memories?.[0]?.photos).toEqual([
      'existing/two.jpg',
      'uploaded/three.jpg',
      'uploaded/four.png',
    ])
  })

  it('preserves existing memory photos while editing and prevents conflicting changes', async () => {
    const user = userEvent.setup()
    const initial: FamilyTree = {
      ...sample,
      memories: [
        {
          id: 'm',
          title: 'Fictional trip',
          date: '2000',
          personIds: ['a'],
          photos: ['existing/photo.jpg'],
        },
      ],
    }
    render(<Harness initial={initial} />)
    await user.click(
      screen.getByRole('button', { name: 'Edit memory Fictional trip' }),
    )
    expect(
      screen.getByRole('button', {
        name: 'Remove photo 1: Photos for Fictional trip',
      }),
    ).toBeDisabled()
    await user.clear(screen.getByLabelText('Title'))
    await user.type(screen.getByLabelText('Title'), 'Fictional journey')
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    expect(savedTree().memories?.[0]).toMatchObject({
      title: 'Fictional journey',
      photos: ['existing/photo.jpg'],
    })
  })

  it('allows removing existing references but explains when uploads are unavailable', async () => {
    const user = userEvent.setup()
    const initial: FamilyTree = {
      ...sample,
      memories: [
        {
          id: 'm',
          title: 'Fictional trip',
          date: '2000',
          personIds: ['a'],
          photos: ['existing/photo.jpg'],
        },
      ],
    }
    render(<Harness initial={initial} canUpload={false} />)
    expect(screen.getByText(/cannot be uploaded/)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Add photo:/ }),
    ).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', {
        name: 'Remove photo 1: Photos for Fictional trip',
      }),
    )
    expect(savedTree().memories?.[0]?.photos).toBeUndefined()
  })

  it('hides upload controls for full birth and wedding collections', () => {
    const initial: FamilyTree = {
      ...sample,
      nodes: [
        {
          ...sample.nodes[0]!,
          data: {
            ...sample.nodes[0]!.data,
            birthPhotos: ['one.jpg', 'two.jpg', 'three.jpg'],
          },
        },
        sample.nodes[1]!,
      ],
      edges: [
        {
          from: 'a',
          to: 'b',
          type: 'marriage',
          photos: ['one.jpg', 'two.jpg', 'three.jpg'],
        },
      ],
    }
    render(<Harness initial={initial} />)
    for (const name of [
      'Birth photos',
      'Wedding photos with Jan Przykładowy',
    ]) {
      const group = screen.getByRole('group', { name })
      expect(within(group).getByText('3 / 3 photos')).toBeInTheDocument()
      expect(
        within(group).queryByRole('button', { name: /Add photo:/ }),
      ).not.toBeInTheDocument()
    }
  })

  it('asks users to save a new memory before adding photos', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Add memory' }))
    expect(
      screen.getByText('Save this memory first, then add photos to it.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(savedTree().memories).toBeUndefined()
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
    await user.click(screen.getByRole('button', { name: 'Save memory' }))
    await user.upload(
      screen.getByLabelText('Add photo: Photos for Fictional holiday', {
        selector: 'input',
      }),
      new File(['image'], 'a.jpg', { type: 'image/jpeg' }),
    )
    const saved = savedTree()
    expect(saved.memories?.[0]).toMatchObject({
      title: 'Fictional holiday',
      personIds: ['a', 'b'],
      photos: ['uploaded/a.jpg'],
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
