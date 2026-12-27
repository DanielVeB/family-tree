import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEmptyTree } from '../model/tree'
import {
  createEmptyTreeInGoogleDriveFolder,
  inspectGoogleDriveFolder,
  uploadGoogleDriveFolderImage,
} from './googleDriveFolder'

const folderMime = 'application/vnd.google-apps.folder'
const jsonFile = {
  id: 'tree-1',
  name: 'Tree.JSON',
  mimeType: 'text/plain',
  capabilities: { canEdit: false },
}
const jsonResponse = (value: unknown) => new Response(JSON.stringify(value))
const metadata = (canAddChildren = true) =>
  jsonResponse({
    id: 'folder-id',
    name: 'Fictional folder',
    mimeType: folderMime,
    capabilities: { canAddChildren },
  })
const listing = (files: unknown[], nextPageToken?: string) =>
  jsonResponse({ files, ...(nextPageToken ? { nextPageToken } : {}) })

afterEach(() => vi.restoreAllMocks())

describe('inspectGoogleDriveFolder', () => {
  it('only reads, counts filenames across pages and supports read-only folders', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(metadata(false))
      .mockResolvedValueOnce(
        listing(
          [
            { id: 'image', name: 'image.png', mimeType: 'image/png' },
            {
              id: 'trash',
              name: 'old.json',
              mimeType: 'application/json',
              trashed: true,
            },
          ],
          'page-2',
        ),
      )
      .mockResolvedValueOnce(listing([jsonFile]))
    const result = await inspectGoogleDriveFolder(
      'https://drive.google.com/drive/folders/folder-id',
      'token',
      fetchImpl,
    )
    expect(result).toEqual({
      folderId: 'folder-id',
      folderName: 'Fictional folder',
      canAddChildren: false,
      treeFile: {
        id: 'tree-1',
        name: 'Tree.JSON',
        mimeType: 'text/plain',
        canEdit: false,
        link: 'https://drive.google.com/file/d/tree-1/view',
      },
    })
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(init?.method).toBeUndefined()
      expect(new URL(String(url)).searchParams.get('supportsAllDrives')).toBe(
        'true',
      )
    }
    const firstList = new URL(String(fetchImpl.mock.calls[1]?.[0]))
    expect(firstList.searchParams.get('includeItemsFromAllDrives')).toBe('true')
    expect(firstList.searchParams.get('q')).toContain('trashed = false')
    expect(
      new URL(String(fetchImpl.mock.calls[2]?.[0])).searchParams.get(
        'pageToken',
      ),
    ).toBe('page-2')
  })

  it('ignores unrelated files and subfolders without creating a tree', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(metadata())
      .mockResolvedValueOnce(
        listing([
          { id: 'notes', name: 'notes.txt', mimeType: 'text/plain' },
          { id: 'image', name: 'photo.png', mimeType: 'image/png' },
          { id: 'subfolder', name: 'archive.json', mimeType: folderMime },
        ]),
      )
    await expect(
      inspectGoogleDriveFolder('folder-id', 'token', fetchImpl),
    ).resolves.toMatchObject({ treeFile: null, canAddChildren: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('rejects multiple JSON files even with different MIME types', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(metadata())
      .mockResolvedValueOnce(
        listing([
          jsonFile,
          { id: 'tree-2', name: 'Other.json', mimeType: 'image/png' },
        ]),
      )
    await expect(
      inspectGoogleDriveFolder('folder-id', 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'multipleJsonFiles' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(fetchImpl.mock.calls.every(([, init]) => !init?.method)).toBe(true)
  })

  it.each([
    [401, 'authRequired'],
    [403, 'permissionDenied'],
    [404, 'notFound'],
    [500, 'requestFailed'],
  ] as const)('maps status %i to %s', async (status, code) => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('', { status }))
    await expect(
      inspectGoogleDriveFolder('folder-id', 'token', fetchImpl),
    ).rejects.toMatchObject({ code })
  })

  it('rejects bad links, incomplete searches, repeated pages, and network failures', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(
      inspectGoogleDriveFolder(
        'https://example.com/folder',
        'token',
        fetchImpl,
      ),
    ).rejects.toMatchObject({ code: 'invalidFolderLink' })
    fetchImpl
      .mockResolvedValueOnce(metadata())
      .mockResolvedValueOnce(
        jsonResponse({ files: [], incompleteSearch: true }),
      )
    await expect(
      inspectGoogleDriveFolder('folder-id', 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'incompleteSearch' })
    fetchImpl
      .mockResolvedValueOnce(metadata())
      .mockResolvedValueOnce(listing([], 'same'))
      .mockResolvedValueOnce(listing([], 'same'))
    await expect(
      inspectGoogleDriveFolder('folder-id', 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'invalidResponse' })
    fetchImpl.mockRejectedValueOnce(new Error('offline'))
    await expect(
      inspectGoogleDriveFolder('folder-id', 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'networkError' })
  })

  it('escapes folder identifiers in Drive queries', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ id: "folder's", name: 'Fake', mimeType: folderMime }),
      )
      .mockResolvedValueOnce(listing([]))
    await inspectGoogleDriveFolder("folder's", 'token', fetchImpl)
    expect(
      new URL(String(fetchImpl.mock.calls[1]?.[0])).searchParams.get('q'),
    ).toContain("'folder\\'s'")
  })
})

describe('createEmptyTreeInGoogleDriveFolder', () => {
  it('creates only after explicit invocation with JSON content and a parent', async () => {
    const created = {
      id: 'created',
      name: 'family-tree.json',
      mimeType: 'application/json',
      capabilities: { canEdit: true },
    }
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(metadata())
      .mockResolvedValueOnce(listing([]))
      .mockResolvedValueOnce(jsonResponse(created))
      .mockResolvedValueOnce(listing([created]))
    const result = await createEmptyTreeInGoogleDriveFolder(
      'folder-id',
      'token',
      fetchImpl,
    )
    expect(result.tree).toEqual(createEmptyTree())
    expect(result.treeFile.id).toBe('created')
    expect(result.treeFile.canEdit).toBe(true)
    const [url, init] = fetchImpl.mock.calls[2]!
    expect(init?.method).toBe('POST')
    expect(new URL(String(url)).searchParams.get('supportsAllDrives')).toBe(
      'true',
    )
    const body = await (init?.body as Blob).text()
    expect(body).toContain('"parents":["folder-id"]')
    expect(body).toContain('"name":"family-tree.json"')
    expect(body).toContain(JSON.stringify(createEmptyTree(), null, 2))
  })

  it('refuses read-only and changed folders before writing', async () => {
    const readonly = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(metadata(false))
      .mockResolvedValueOnce(listing([]))
    await expect(
      createEmptyTreeInGoogleDriveFolder('folder-id', 'token', readonly),
    ).rejects.toMatchObject({ code: 'permissionDenied' })
    expect(readonly).toHaveBeenCalledTimes(2)
    const changed = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(metadata())
      .mockResolvedValueOnce(listing([jsonFile]))
    await expect(
      createEmptyTreeInGoogleDriveFolder('folder-id', 'token', changed),
    ).rejects.toMatchObject({ code: 'folderChanged' })
    expect(changed).toHaveBeenCalledTimes(2)
  })

  it.each([
    [[jsonFile], 'folderChanged'],
    [
      [
        jsonFile,
        { id: 'another-tree', name: 'another.json', mimeType: 'text/plain' },
      ],
      'multipleJsonFiles',
    ],
  ] as const)(
    'rechecks after confirmation and refuses newly added JSON files',
    async (newFiles, code) => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(metadata())
        .mockResolvedValueOnce(listing([]))
        .mockResolvedValueOnce(metadata())
        .mockResolvedValueOnce(listing([...newFiles]))
      await expect(
        inspectGoogleDriveFolder('folder-id', 'token', fetchImpl),
      ).resolves.toMatchObject({ treeFile: null })
      await expect(
        createEmptyTreeInGoogleDriveFolder('folder-id', 'token', fetchImpl),
      ).rejects.toMatchObject({ code })
      expect(fetchImpl).toHaveBeenCalledTimes(4)
      expect(fetchImpl.mock.calls.every(([, init]) => !init?.method)).toBe(true)
    },
  )

  it('reports a competing JSON created during the request', async () => {
    const created = {
      id: 'created',
      name: 'family-tree.json',
      mimeType: 'application/json',
    }
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(metadata())
      .mockResolvedValueOnce(listing([]))
      .mockResolvedValueOnce(jsonResponse(created))
      .mockResolvedValueOnce(listing([created, jsonFile]))
    await expect(
      createEmptyTreeInGoogleDriveFolder('folder-id', 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'multipleJsonFiles' })
  })
})

describe('uploadGoogleDriveFolderImage', () => {
  it('uploads binary in multipart format with unique name and parent', async () => {
    const image = new File(['fake image bytes'], 'original.JPEG', {
      type: 'image/jpeg',
    })
    const uuid = '11111111-1111-4111-8111-111111111111'
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(uuid)
    const name = `${uuid}.jpeg`
    const created = { id: 'image-id', name, mimeType: 'image/jpeg' }
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(listing([]))
      .mockResolvedValueOnce(jsonResponse(created))
      .mockResolvedValueOnce(listing([created]))
    await expect(
      uploadGoogleDriveFolderImage('folder-id', image, 'token', fetchImpl),
    ).resolves.toBe(name)
    const [, init] = fetchImpl.mock.calls[1]!
    expect(init?.method).toBe('POST')
    const body = await (init?.body as Blob).text()
    expect(body).toContain('"parents":["folder-id"]')
    expect(body).toContain('"mimeType":"image/jpeg"')
    expect(body).toContain('fake image bytes')
    expect(body).not.toContain('original.JPEG')
  })

  it('avoids known collisions and detects a competing duplicate after upload', async () => {
    const first = '11111111-1111-4111-8111-111111111111'
    const second = '22222222-2222-4222-8222-222222222222'
    vi.spyOn(crypto, 'randomUUID')
      .mockReturnValueOnce(first)
      .mockReturnValue(second)
    const image = new File(['x'], 'image.png', { type: 'image/png' })
    const collision = { id: 'old', name: `${first}.png`, mimeType: 'image/png' }
    const created = { id: 'new', name: `${second}.png`, mimeType: 'image/png' }
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(listing([collision]))
      .mockResolvedValueOnce(jsonResponse(created))
      .mockResolvedValueOnce(listing([created, { ...created, id: 'rival' }]))
    await expect(
      uploadGoogleDriveFolderImage('folder-id', image, 'token', fetchImpl),
    ).rejects.toMatchObject({ code: 'filenameConflict' })
  })

  it('rejects unsupported, empty and oversized files without requests', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    for (const [file, code] of [
      [
        new File(['x'], 'photo.svg', { type: 'image/svg+xml' }),
        'unsupportedImageType',
      ],
      [new File([], 'photo.png', { type: 'image/png' }), 'invalidImageSize'],
      [
        new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'photo.png', {
          type: 'image/png',
        }),
        'invalidImageSize',
      ],
    ] as const) {
      await expect(
        uploadGoogleDriveFolderImage('folder-id', file, 'token', fetchImpl),
      ).rejects.toMatchObject({ code })
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('propagates upload permission failures', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(listing([]))
      .mockResolvedValueOnce(new Response('', { status: 403 }))
    await expect(
      uploadGoogleDriveFolderImage(
        'folder-id',
        new File(['x'], 'a.gif', { type: 'image/gif' }),
        'token',
        fetchImpl,
      ),
    ).rejects.toMatchObject({ code: 'permissionDenied' })
  })
})
