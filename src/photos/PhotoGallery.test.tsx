import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import '../i18n'
import { GoogleDrivePhotoError } from '../io/googleDrivePhotos'
import {
  PhotoAvatar,
  PhotoGallery,
  PhotoProvider,
  TimelinePhotoCollage,
} from './PhotoGallery'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Drive photo presentation', () => {
  it('deduplicates requests and revokes blob URLs on unmount', async () => {
    const createUrl = vi.fn(() => 'blob:fictional')
    const revokeUrl = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createUrl,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeUrl,
    })
    const loadPhoto = vi.fn(
      async () => new Blob(['image'], { type: 'image/png' }),
    )
    const { unmount } = render(
      <StrictMode>
        <PhotoProvider
          folderId="folder"
          token="token"
          loadPhoto={loadPhoto}
          onConnect={() => {}}
        >
          <PhotoAvatar path="birth/photo.png" initials="AT" />
          <PhotoGallery paths={['birth/photo.png']} />
        </PhotoProvider>
      </StrictMode>,
    )
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(1))
    expect(document.querySelectorAll('img')).toHaveLength(2)
    unmount()
    await waitFor(() =>
      expect(revokeUrl).toHaveBeenCalledWith('blob:fictional'),
    )
  })

  it('does not request photos without authorization and offers a connection', async () => {
    const connect = vi.fn()
    const loadPhoto = vi.fn(async () => new Blob())
    render(
      <PhotoProvider
        folderId="folder"
        token={undefined}
        loadPhoto={loadPhoto}
        onConnect={connect}
      >
        <PhotoGallery paths={['photo.png']} />
      </PhotoProvider>,
    )
    expect(screen.getByText('Photo unavailable')).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect to Google Drive' }),
    )
    expect(connect).toHaveBeenCalledOnce()
    expect(loadPhoto).not.toHaveBeenCalled()
  })

  it('explains that a folder is needed before connecting', () => {
    const loadPhoto = vi.fn(async () => new Blob())
    render(
      <PhotoProvider
        folderId={undefined}
        token="token"
        loadPhoto={loadPhoto}
        onConnect={() => {}}
      >
        <PhotoGallery paths={['photo.png']} />
      </PhotoProvider>,
    )
    expect(
      screen.getByText(
        'Choose a photo folder in Photos and memories to see these photos.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Connect to Google Drive' }),
    ).not.toBeInTheDocument()
    expect(loadPhoto).not.toHaveBeenCalled()
  })

  it('retries a failed photo only after the user requests it', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:retry'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    const loadPhoto = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Blob(['image'], { type: 'image/png' }))
    render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={loadPhoto}
        onConnect={() => {}}
      >
        <PhotoGallery paths={['photo.png']} />
      </PhotoProvider>,
    )
    await screen.findByText('Photo unavailable')
    expect(loadPhoto).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Retry photos' }))
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(document.querySelector('img')).not.toBeNull())
  })

  it('releases an old photo when its path is replaced', async () => {
    const createUrl = vi
      .fn()
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second')
    const revokeUrl = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createUrl,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeUrl,
    })
    const loadPhoto = vi.fn(
      async () => new Blob(['image'], { type: 'image/png' }),
    )
    const provider = (path: string) => (
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={loadPhoto}
        onConnect={() => {}}
      >
        <PhotoAvatar path={path} initials="AT" />
      </PhotoProvider>
    )
    const { rerender } = render(provider('first.png'))
    await waitFor(() =>
      expect(document.querySelector('img')).toHaveAttribute(
        'src',
        'blob:first',
      ),
    )
    rerender(provider('second.png'))
    await waitFor(() =>
      expect(document.querySelector('img')).toHaveAttribute(
        'src',
        'blob:second',
      ),
    )
    await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith('blob:first'))
  })

  it('limits concurrent Drive photo loads', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:fictional'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    const pending: Array<(blob: Blob) => void> = []
    const loadPhoto = vi.fn(
      () => new Promise<Blob>((resolve) => pending.push(resolve)),
    )
    render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={loadPhoto}
        onConnect={() => {}}
      >
        {['a', 'b', 'c', 'd', 'e'].map((path) => (
          <PhotoAvatar key={path} path={path} initials="AT" />
        ))}
      </PhotoProvider>,
    )
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledTimes(4))
    pending[0]!(new Blob(['image'], { type: 'image/png' }))
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledTimes(5))
  })

  it('lets the user reconnect after a previously authorized request fails', async () => {
    const connect = vi.fn()
    const loadPhoto = vi.fn().mockRejectedValue(new Error('authRequired'))
    render(
      <PhotoProvider
        folderId="folder"
        token="expired-token"
        loadPhoto={loadPhoto}
        onConnect={connect}
      >
        <PhotoGallery paths={['photo.png']} />
      </PhotoProvider>,
    )
    await screen.findByText('Photo unavailable')
    await userEvent.click(
      screen.getByRole('button', { name: 'Connect to Google Drive' }),
    )
    expect(connect).toHaveBeenCalledOnce()
  })

  it('explains ambiguous photo paths', async () => {
    const loadPhoto = vi
      .fn()
      .mockRejectedValue(new GoogleDrivePhotoError('ambiguousPath'))
    render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={loadPhoto}
        onConnect={() => {}}
      >
        <PhotoGallery paths={['photo.png']} />
      </PhotoProvider>,
    )
    expect(
      await screen.findByText(/More than one Drive file has this name/),
    ).toBeInTheDocument()
  })

  it('shows a placeholder when the browser cannot decode an image', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:invalid'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    const loadPhoto = vi.fn(
      async () => new Blob(['invalid'], { type: 'image/png' }),
    )
    render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={loadPhoto}
        onConnect={() => {}}
      >
        <PhotoGallery paths={['photo.png']} />
      </PhotoProvider>,
    )
    fireEvent.error(await screen.findByRole('img', { name: 'Photo 1' }))
    expect(screen.getByText('Photo unavailable')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Retry photos' }))
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledTimes(2))
  })

  it('does not create a blob URL after the view is closed', async () => {
    const createUrl = vi.fn(() => 'blob:late')
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createUrl,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    let finish!: (blob: Blob) => void
    const loadPhoto = vi.fn(
      () =>
        new Promise<Blob>((resolve) => {
          finish = resolve
        }),
    )
    const { unmount } = render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={loadPhoto}
        onConnect={() => {}}
      >
        <PhotoAvatar path="photo.png" initials="AT" />
      </PhotoProvider>,
    )
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledOnce())
    unmount()
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    finish(new Blob(['image'], { type: 'image/png' }))
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    expect(createUrl).not.toHaveBeenCalled()
  })

  it('hides the timeline photo section when there are no photos', () => {
    render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={async () => new Blob()}
        onConnect={() => {}}
      >
        <TimelinePhotoCollage paths={[]} />
      </PhotoProvider>,
    )
    expect(
      document.querySelector('.photos-gallery--timeline'),
    ).not.toBeInTheDocument()
  })

  it('uses a 2:1 frame and adapts tile widths to loaded image dimensions', async () => {
    let urlCount = 0
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => `blob:collage-${urlCount++}`),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={async () => new Blob(['image'], { type: 'image/png' })}
        onConnect={() => {}}
      >
        <TimelinePhotoCollage paths={['one.jpg', 'two.jpg']} />
      </PhotoProvider>,
    )

    const images = await screen.findAllByRole('img')
    const dimensions = [
      [900, 1600],
      [1600, 900],
    ]
    images.forEach((image, index) => {
      Object.defineProperty(image, 'naturalWidth', {
        configurable: true,
        value: dimensions[index]![0],
      })
      Object.defineProperty(image, 'naturalHeight', {
        configurable: true,
        value: dimensions[index]![1],
      })
      fireEvent.load(image)
    })

    const frame = document.querySelector(
      '.photos-gallery__items--timeline',
    ) as HTMLElement
    await waitFor(() =>
      expect(frame.style.gridTemplateColumns).toBe(
        '0.5625fr 1.7777777777777777fr',
      ),
    )
    expect(frame).toHaveClass('photos-gallery__items--pair')
    expect(frame).toHaveStyle({ aspectRatio: '2 / 1' })
  })

  it('layers a portrait photo over its blurred fill copy in the timeline', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:portrait'),
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    })
    render(
      <PhotoProvider
        folderId="folder"
        token="token"
        loadPhoto={async () => new Blob(['image'], { type: 'image/png' })}
        onConnect={() => {}}
      >
        <TimelinePhotoCollage paths={['portrait.jpg']} />
      </PhotoProvider>,
    )
    const image = await screen.findByRole('img', { name: 'Photo 1' })
    Object.defineProperty(image, 'naturalWidth', {
      configurable: true,
      value: 800,
    })
    Object.defineProperty(image, 'naturalHeight', {
      configurable: true,
      value: 1200,
    })
    fireEvent.load(image)

    await waitFor(() => {
      expect(
        document.querySelector(
          '.photos-gallery__item--timeline .photos-gallery__blurred',
        ),
      ).toBeInTheDocument()
    })
    expect(
      document.querySelector(
        '.photos-gallery__item--timeline .photos-gallery__foreground',
      ),
    ).toHaveAttribute('alt', 'Photo 1')
  })
})
