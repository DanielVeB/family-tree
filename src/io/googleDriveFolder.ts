import { createEmptyTree, PhotoFolderIdSchema } from '../model/tree'
import { serializeTree } from './exportTree'
import { parseGoogleDriveFolderId } from './googleDrivePhotos'

export type GoogleDriveFolderErrorCode =
  | 'invalidFolderLink'
  | 'invalidFolderId'
  | 'authRequired'
  | 'permissionDenied'
  | 'notFound'
  | 'notFolder'
  | 'multipleJsonFiles'
  | 'folderChanged'
  | 'filenameConflict'
  | 'unsupportedImageType'
  | 'invalidImageSize'
  | 'networkError'
  | 'invalidResponse'
  | 'incompleteSearch'
  | 'requestFailed'

export class GoogleDriveFolderError extends Error {
  constructor(
    readonly code: GoogleDriveFolderErrorCode,
    readonly status?: number,
  ) {
    super(code)
    this.name = 'GoogleDriveFolderError'
  }
}

export interface GoogleDriveFolderFile {
  id: string
  name: string
  mimeType: string
  canEdit: boolean
}

export interface GoogleDriveFolderInspection {
  folderId: string
  folderName: string
  canAddChildren: boolean
  treeFile: (GoogleDriveFolderFile & { link: string }) | null
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files'
const FOLDER_MIME = 'application/vnd.google-apps.folder'
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const IMAGE_EXTENSIONS = new Map<string, readonly string[]>([
  ['image/jpeg', ['jpg', 'jpeg']],
  ['image/png', ['png']],
  ['image/gif', ['gif']],
  ['image/webp', ['webp']],
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function assertFolderId(folderId: string): void {
  if (!PhotoFolderIdSchema.safeParse(folderId).success) {
    throw new GoogleDriveFolderError('invalidFolderId')
  }
}

async function request(
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  init?: RequestInit,
): Promise<Response> {
  if (!accessToken) throw new GoogleDriveFolderError('authRequired')
  let response: Response
  try {
    response = await fetchImpl(url, {
      ...init,
      headers: { ...init?.headers, Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    throw new GoogleDriveFolderError('networkError')
  }
  if (!response.ok) {
    const code =
      response.status === 401
        ? 'authRequired'
        : response.status === 403
          ? 'permissionDenied'
          : response.status === 404
            ? 'notFound'
            : 'requestFailed'
    throw new GoogleDriveFolderError(code, response.status)
  }
  return response
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    throw new GoogleDriveFolderError('invalidResponse')
  }
}

async function listChildren(
  folderId: string,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<GoogleDriveFolderFile[]> {
  const files = new Map<string, GoogleDriveFolderFile>()
  const seenTokens = new Set<string>()
  let pageToken: string | undefined
  do {
    const url = new URL(DRIVE_API)
    const escapedFolderId = folderId
      .replaceAll('\\', '\\\\')
      .replaceAll("'", "\\'")
    url.searchParams.set(
      'q',
      `'${escapedFolderId}' in parents and trashed = false`,
    )
    url.searchParams.set(
      'fields',
      'nextPageToken,incompleteSearch,files(id,name,mimeType,trashed,capabilities(canEdit))',
    )
    url.searchParams.set('pageSize', '1000')
    url.searchParams.set('supportsAllDrives', 'true')
    url.searchParams.set('includeItemsFromAllDrives', 'true')
    url.searchParams.set('corpora', 'allDrives')
    if (pageToken) {
      if (seenTokens.has(pageToken)) {
        throw new GoogleDriveFolderError('invalidResponse')
      }
      seenTokens.add(pageToken)
      url.searchParams.set('pageToken', pageToken)
    }
    const body = await readJson(
      await request(url.toString(), accessToken, fetchImpl),
    )
    if (!isRecord(body) || !Array.isArray(body.files)) {
      throw new GoogleDriveFolderError('invalidResponse')
    }
    if (
      body.incompleteSearch !== undefined &&
      typeof body.incompleteSearch !== 'boolean'
    ) {
      throw new GoogleDriveFolderError('invalidResponse')
    }
    if (body.incompleteSearch)
      throw new GoogleDriveFolderError('incompleteSearch')
    for (const file of body.files) {
      if (
        !isRecord(file) ||
        typeof file.id !== 'string' ||
        !file.id ||
        typeof file.name !== 'string' ||
        typeof file.mimeType !== 'string' ||
        !file.mimeType ||
        (file.trashed !== undefined && typeof file.trashed !== 'boolean') ||
        (file.capabilities !== undefined && !isRecord(file.capabilities))
      ) {
        throw new GoogleDriveFolderError('invalidResponse')
      }
      if (!file.trashed) {
        files.set(file.id, {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          canEdit:
            isRecord(file.capabilities) && file.capabilities.canEdit === true,
        })
      }
    }
    if (
      body.nextPageToken !== undefined &&
      (typeof body.nextPageToken !== 'string' || !body.nextPageToken)
    ) {
      throw new GoogleDriveFolderError('invalidResponse')
    }
    pageToken = body.nextPageToken as string | undefined
  } while (pageToken)
  return [...files.values()]
}

function treeFiles(files: GoogleDriveFolderFile[]): GoogleDriveFolderFile[] {
  return files.filter(
    (file) => file.mimeType !== FOLDER_MIME && /\.json$/iu.test(file.name),
  )
}

function fileLink(id: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`
}

/** Inspection only: no files are created until the caller explicitly requests it. */
export async function inspectGoogleDriveFolder(
  link: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleDriveFolderInspection> {
  const folderId = parseGoogleDriveFolderId(link)
  if (!folderId) throw new GoogleDriveFolderError('invalidFolderLink')
  const url = new URL(`${DRIVE_API}/${encodeURIComponent(folderId)}`)
  url.searchParams.set(
    'fields',
    'id,name,mimeType,trashed,capabilities(canAddChildren)',
  )
  url.searchParams.set('supportsAllDrives', 'true')
  const metadata = await readJson(
    await request(url.toString(), accessToken, fetchImpl),
  )
  if (
    !isRecord(metadata) ||
    metadata.id !== folderId ||
    typeof metadata.name !== 'string' ||
    typeof metadata.mimeType !== 'string' ||
    (metadata.trashed !== undefined && typeof metadata.trashed !== 'boolean') ||
    (metadata.capabilities !== undefined && !isRecord(metadata.capabilities))
  ) {
    throw new GoogleDriveFolderError('invalidResponse')
  }
  if (metadata.trashed) throw new GoogleDriveFolderError('notFound')
  if (metadata.mimeType !== FOLDER_MIME)
    throw new GoogleDriveFolderError('notFolder')
  const files = treeFiles(await listChildren(folderId, accessToken, fetchImpl))
  if (files.length > 1) throw new GoogleDriveFolderError('multipleJsonFiles')
  const treeFile = files[0]
  return {
    folderId,
    folderName: metadata.name,
    canAddChildren:
      isRecord(metadata.capabilities) &&
      metadata.capabilities.canAddChildren === true,
    treeFile: treeFile ? { ...treeFile, link: fileLink(treeFile.id) } : null,
  }
}

async function createFile(
  folderId: string,
  name: string,
  mimeType: string,
  content: Blob,
  accessToken: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  const boundary = `family-tree-${crypto.randomUUID()}`
  const body = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
      JSON.stringify({ name, mimeType, parents: [folderId] }),
      `\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      content,
      `\r\n--${boundary}--\r\n`,
    ],
    { type: `multipart/related; boundary=${boundary}` },
  )
  const url = new URL(UPLOAD_API)
  url.searchParams.set('uploadType', 'multipart')
  url.searchParams.set('supportsAllDrives', 'true')
  url.searchParams.set('fields', 'id,name')
  const result = await readJson(
    await request(url.toString(), accessToken, fetchImpl, {
      method: 'POST',
      headers: { 'Content-Type': body.type },
      body,
    }),
  )
  if (
    !isRecord(result) ||
    typeof result.id !== 'string' ||
    !result.id ||
    result.name !== name
  ) {
    throw new GoogleDriveFolderError('invalidResponse')
  }
  return result.id
}

/**
 * Call only after replacement confirmation. Drive has no atomic folder-empty
 * precondition; concurrent external creations may still race these checks.
 */
export async function createEmptyTreeInGoogleDriveFolder(
  folderId: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  treeFile: GoogleDriveFolderFile & { link: string }
  tree: ReturnType<typeof createEmptyTree>
}> {
  assertFolderId(folderId)
  const folder = await inspectGoogleDriveFolder(
    folderId,
    accessToken,
    fetchImpl,
  )
  if (folder.treeFile) throw new GoogleDriveFolderError('folderChanged')
  if (!folder.canAddChildren)
    throw new GoogleDriveFolderError('permissionDenied')
  const tree = createEmptyTree()
  const name = 'family-tree.json'
  const mimeType = 'application/json'
  const id = await createFile(
    folderId,
    name,
    mimeType,
    new Blob([serializeTree(tree)], { type: mimeType }),
    accessToken,
    fetchImpl,
  )
  const files = treeFiles(await listChildren(folderId, accessToken, fetchImpl))
  if (files.length > 1) throw new GoogleDriveFolderError('multipleJsonFiles')
  if (files.length !== 1 || files[0]?.id !== id) {
    throw new GoogleDriveFolderError('folderChanged')
  }
  return { treeFile: { ...files[0]!, link: fileLink(id) }, tree }
}

/** Uploads a new binary image without modifying existing Drive files. */
export async function uploadGoogleDriveFolderImage(
  folderId: string,
  file: File,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  assertFolderId(folderId)
  const mimeType = file.type.toLowerCase()
  const extensions = IMAGE_EXTENSIONS.get(mimeType)
  if (!extensions) throw new GoogleDriveFolderError('unsupportedImageType')
  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    throw new GoogleDriveFolderError('invalidImageSize')
  }
  const originalExtension = file.name.split('.').pop()?.toLowerCase()
  const extension =
    originalExtension && extensions.includes(originalExtension)
      ? originalExtension
      : extensions[0]!
  const existing = await listChildren(folderId, accessToken, fetchImpl)
  let name = ''
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = `${crypto.randomUUID()}.${extension}`
    if (!existing.some((item) => item.name === candidate)) {
      name = candidate
      break
    }
  }
  if (!name) throw new GoogleDriveFolderError('filenameConflict')
  const id = await createFile(
    folderId,
    name,
    mimeType,
    file,
    accessToken,
    fetchImpl,
  )
  const matching = (
    await listChildren(folderId, accessToken, fetchImpl)
  ).filter((item) => item.name === name)
  if (matching.length !== 1 || matching[0]?.id !== id) {
    throw new GoogleDriveFolderError('filenameConflict')
  }
  return name
}
