import { describe, expect, it, vi } from 'vitest'
import {
  GoogleDrivePhotoError,
  loadGoogleDrivePhoto,
  parseGoogleDriveFolderId,
  resolveGoogleDrivePhotoFileId,
  validateGoogleDrivePhotoPath,
} from './googleDrivePhotos'

const folderMimeType = 'application/vnd.google-apps.folder'

function listing(
  files: Array<{ id: string; name: string; mimeType: string }>,
  nextPageToken?: string,
) {
  return new Response(
    JSON.stringify({
      files,
      ...(nextPageToken === undefined ? {} : { nextPageToken }),
    }),
    { status: 200 },
  )
}

describe('parseGoogleDriveFolderId', () => {
  it('parses common Drive folder links and decodes the folder id', () => {
    expect(parseGoogleDriveFolderId('folder_ABC-123')).toBe('folder_ABC-123')
    expect(
      parseGoogleDriveFolderId(
        'https://drive.google.com/drive/folders/folder-123?usp=sharing',
      ),
    ).toBe('folder-123')
    expect(
      parseGoogleDriveFolderId(
        'https://drive.google.com/drive/u/0/folders/folder%2Did',
      ),
    ).toBe('folder-id')
  })

  it('accepts the same folder IDs from bare input and links without changing them', () => {
    for (const id of ['folder.id', "folder's name", ' folder ', 'Zażółć']) {
      expect(parseGoogleDriveFolderId(id)).toBe(id)
      expect(
        parseGoogleDriveFolderId(
          `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`,
        ),
      ).toBe(id)
    }
  })

  it.each([
    '',
    '   ',
    'folder\u0000id',
    'http://drive.google.com/drive/folders/id',
    'https://drive.google.com.evil.example/drive/folders/id',
    'https://drive.google.com/file/d/id/view',
    'https://drive.google.com/drive/folders/a%2Fb',
    'https://user@drive.google.com/drive/folders/id',
    'folder/id',
  ])('rejects unsupported or unsafe folder link %s', (link) => {
    expect(parseGoogleDriveFolderId(link)).toBeNull()
  })
})

describe('validateGoogleDrivePhotoPath', () => {
  it('preserves ordinary relative path segments, including special filename characters', () => {
    expect(
      validateGoogleDrivePhotoPath("family/O'Brien & friends (夏).png"),
    ).toEqual(['family', "O'Brien & friends (夏).png"])
  })

  it.each([
    '',
    '/photo.png',
    '../photo.png',
    'family/../photo.png',
    'family//photo.png',
    'family/',
    'family\\photo.png',
    'C:/family/photo.png',
    'c:/photo.png',
    'family/\u0000photo.png',
  ])('rejects unsafe path %j', (path) => {
    expect(() => validateGoogleDrivePhotoPath(path)).toThrow(
      expect.objectContaining({ code: 'invalidPath' }),
    )
  })
})

describe('resolveGoogleDrivePhotoFileId', () => {
  it('walks nested folders across pages and requests shared-drive listings', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        listing(
          [{ id: 'folder-child', name: 'family', mimeType: folderMimeType }],
          'page/2 +',
        ),
      )
      .mockResolvedValueOnce(listing([]))
      .mockResolvedValueOnce(
        listing([
          {
            id: 'photo-1',
            name: "O'Brien & friends (夏).png",
            mimeType: 'image/png',
          },
        ]),
      )

    await expect(
      resolveGoogleDrivePhotoFileId(
        'root-folder',
        "family/O'Brien & friends (夏).png",
        'authorized-token',
        fetchImpl,
      ),
    ).resolves.toBe('photo-1')

    const firstUrl = new URL(fetchImpl.mock.calls[0]![0] as string)
    const secondUrl = new URL(fetchImpl.mock.calls[1]![0] as string)
    const thirdUrl = new URL(fetchImpl.mock.calls[2]![0] as string)
    expect(firstUrl.searchParams.get('corpora')).toBe('allDrives')
    expect(firstUrl.searchParams.get('supportsAllDrives')).toBe('true')
    expect(firstUrl.searchParams.get('includeItemsFromAllDrives')).toBe('true')
    expect(firstUrl.searchParams.get('q')).toBe(
      "'root-folder' in parents and trashed = false",
    )
    expect(secondUrl.searchParams.get('pageToken')).toBe('page/2 +')
    expect(secondUrl.searchParams.get('q')).toBe(
      "'root-folder' in parents and trashed = false",
    )
    expect(thirdUrl.searchParams.get('q')).toBe(
      "'folder-child' in parents and trashed = false",
    )
    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.objectContaining({
        headers: { Authorization: 'Bearer authorized-token' },
      }),
    )
  })

  it('rejects ambiguous duplicate names across all result pages', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        listing(
          [{ id: 'same-1', name: 'photo.jpg', mimeType: 'image/jpeg' }],
          'next',
        ),
      )
      .mockResolvedValueOnce(
        listing([{ id: 'same-2', name: 'photo.jpg', mimeType: 'image/jpeg' }]),
      )

    await expect(
      resolveGoogleDrivePhotoFileId('folder', 'photo.jpg', 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'ambiguousPath' })
  })

  it('rejects non-folder path segments and missing paths', async () => {
    const file = listing([
      { id: 'photo', name: 'photo.jpg', mimeType: 'image/jpeg' },
    ])
    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg/child.png',
        'token',
        vi.fn<typeof fetch>().mockResolvedValue(file),
      ),
    ).rejects.toMatchObject({ code: 'notFolder' })
    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'missing.jpg',
        'token',
        vi.fn<typeof fetch>().mockResolvedValue(listing([])),
      ),
    ).rejects.toMatchObject({ code: 'pathNotFound' })
  })

  it('rejects incomplete or malformed API listings rather than resolving partial results', async () => {
    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg',
        'token',
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(
            new Response(JSON.stringify({ files: [], incompleteSearch: true })),
          ),
      ),
    ).rejects.toMatchObject({ code: 'incompleteSearch' })
    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg',
        'token',
        vi.fn<typeof fetch>().mockResolvedValue(new Response('{}')),
      ),
    ).rejects.toMatchObject({ code: 'invalidResponse' })
  })

  it.each([
    [401, 'authRequired'],
    [403, 'permissionDenied'],
    [404, 'notFound'],
  ] as const)('maps Drive status %i to %s', async (status, code) => {
    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg',
        'token',
        vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status })),
      ),
    ).rejects.toMatchObject({ code })
  })

  it('requires an access token and reports network failures as typed errors', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(
      resolveGoogleDrivePhotoFileId('folder', 'photo.jpg', '', fetchImpl),
    ).rejects.toMatchObject({ code: 'authRequired' })
    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg',
        'token',
        vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')),
      ),
    ).rejects.toBeInstanceOf(GoogleDrivePhotoError)
    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg',
        'token',
        vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')),
      ),
    ).rejects.toMatchObject({ code: 'networkError' })
  })

  it('passes abort signals to requests and reports cancelled requests', async () => {
    const controller = new AbortController()
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
          controller.abort()
          if (init?.signal?.aborted) {
            reject(new DOMException('Aborted', 'AbortError'))
          }
        }),
    )

    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg',
        'token',
        fetchImpl,
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: 'aborted' })
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
  })

  it('does not send requests when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchImpl = vi.fn<typeof fetch>()

    await expect(
      resolveGoogleDrivePhotoFileId(
        'folder',
        'photo.jpg',
        'token',
        fetchImpl,
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: 'aborted' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('loadGoogleDrivePhoto', () => {
  it('fetches media by resolved ID and returns a supported image blob', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        listing([{ id: 'photo/id', name: 'photo.png', mimeType: 'image/png' }]),
      )
      .mockResolvedValueOnce(
        new Response('fake image bytes', {
          status: 200,
          headers: { 'Content-Type': 'image/png; charset=binary' },
        }),
      )

    const result = await loadGoogleDrivePhoto(
      'folder',
      'photo.png',
      'token',
      fetchImpl,
    )
    expect(result.type).toBe('image/png')
    expect(await result.text()).toBe('fake image bytes')
    const mediaUrl = new URL(fetchImpl.mock.calls[1]![0] as string)
    expect(mediaUrl.pathname).toBe('/drive/v3/files/photo%2Fid')
    expect(mediaUrl.searchParams.get('alt')).toBe('media')
    expect(mediaUrl.searchParams.get('supportsAllDrives')).toBe('true')
  })

  it('rejects missing and non-image content types', async () => {
    const photoListing = () =>
      listing([{ id: 'photo', name: 'photo.jpg', mimeType: 'image/jpeg' }])
    for (const [headers, expectedCode] of [
      [undefined, 'invalidContentType'],
      [{ 'Content-Type': 'application/pdf' }, 'unsupportedImageType'],
      [{ 'Content-Type': 'image/svg+xml' }, 'unsupportedImageType'],
      [{ 'Content-Type': 'text/html' }, 'unsupportedImageType'],
      [{ 'Content-Type': 'image/avif' }, 'unsupportedImageType'],
    ] as const) {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(photoListing())
        .mockResolvedValueOnce(new Response(null, { status: 200, headers }))
      await expect(
        loadGoogleDrivePhoto('folder', 'photo.jpg', 'token', fetchImpl),
      ).rejects.toMatchObject({ code: expectedCode })
    }
  })

  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])(
    'accepts safe raster type %s',
    async (mimeType) => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          listing([{ id: 'photo', name: 'photo', mimeType }]),
        )
        .mockResolvedValueOnce(
          new Response('fake image bytes', {
            headers: { 'Content-Type': `${mimeType}; charset=binary` },
          }),
        )

      await expect(
        loadGoogleDrivePhoto('folder', 'photo', 'token', fetchImpl),
      ).resolves.toMatchObject({ type: mimeType })
    },
  )

  it('rejects invalid folder IDs before making requests', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(
      loadGoogleDrivePhoto('bad/folder', 'photo.jpg', 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'invalidFolderId' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
