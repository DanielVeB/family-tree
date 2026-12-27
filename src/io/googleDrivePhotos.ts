import { isSafePhotoPath, PhotoFolderIdSchema } from '../model/tree'

export type GoogleDrivePhotoErrorCode =
  | 'invalidFolderLink'
  | 'invalidFolderId'
  | 'invalidPath'
  | 'authRequired'
  | 'permissionDenied'
  | 'notFound'
  | 'pathNotFound'
  | 'ambiguousPath'
  | 'notFolder'
  | 'aborted'
  | 'networkError'
  | 'invalidResponse'
  | 'incompleteSearch'
  | 'invalidContentType'
  | 'unsupportedImageType'
  | 'requestFailed'

export class GoogleDrivePhotoError extends Error {
  constructor(
    readonly code: GoogleDrivePhotoErrorCode,
    readonly status?: number,
  ) {
    super(code)
    this.name = 'GoogleDrivePhotoError'
  }
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3/files'
const DRIVE_FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder'
const allowedImageTypes = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
])

export function parseGoogleDriveFolderId(link: string): string | null {
  if (PhotoFolderIdSchema.safeParse(link).success) return link
  const value = link.trim()

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname.toLowerCase() !== 'drive.google.com' ||
    url.port ||
    url.username ||
    url.password
  ) {
    return null
  }

  const match = url.pathname.match(
    /\/(?:drive\/(?:u\/\d+\/)?|u\/\d+\/)?folders\/([^/]+)\/?$/u,
  )
  if (!match?.[1]) return null

  let folderId: string
  try {
    folderId = decodeURIComponent(match[1])
  } catch {
    return null
  }
  return PhotoFolderIdSchema.safeParse(folderId).success ? folderId : null
}

export function validateGoogleDrivePhotoPath(path: string): string[] {
  if (!isSafePhotoPath(path)) throw new GoogleDrivePhotoError('invalidPath')
  return path.split('/')
}

function assertFolderId(folderId: string): void {
  if (!PhotoFolderIdSchema.safeParse(folderId).success) {
    throw new GoogleDrivePhotoError('invalidFolderId')
  }
}

function errorForStatus(status: number): GoogleDrivePhotoError {
  if (status === 401) return new GoogleDrivePhotoError('authRequired', status)
  if (status === 403)
    return new GoogleDrivePhotoError('permissionDenied', status)
  if (status === 404) return new GoogleDrivePhotoError('notFound', status)
  return new GoogleDrivePhotoError('requestFailed', status)
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new GoogleDrivePhotoError('aborted')
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  )
}

async function authorizedGet(
  url: URL,
  accessToken: string,
  baseFetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<Response> {
  if (!accessToken) throw new GoogleDrivePhotoError('authRequired')
  throwIfAborted(signal)
  const fetchImpl: typeof fetch = (input, init) =>
    baseFetchImpl(input, { ...init, signal })
  let response: Response
  try {
    response = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw new GoogleDrivePhotoError('aborted')
    }
    throw new GoogleDrivePhotoError('networkError')
  }
  if (!response.ok) throw errorForStatus(response.status)
  return response
}

interface DriveFile {
  id: string
  name: string
  mimeType: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function listChildFiles(
  folderId: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<DriveFile[]> {
  const files: DriveFile[] = []
  const seenPageTokens = new Set<string>()
  let pageToken: string | undefined

  while (true) {
    const url = new URL(DRIVE_API)
    url.searchParams.set(
      'q',
      `'${folderId.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}' in parents and trashed = false`,
    )
    url.searchParams.set(
      'fields',
      'nextPageToken,incompleteSearch,files(id,name,mimeType)',
    )
    url.searchParams.set('pageSize', '1000')
    url.searchParams.set('supportsAllDrives', 'true')
    url.searchParams.set('includeItemsFromAllDrives', 'true')
    url.searchParams.set('corpora', 'allDrives')
    if (pageToken) {
      if (seenPageTokens.has(pageToken)) {
        throw new GoogleDrivePhotoError('invalidResponse')
      }
      seenPageTokens.add(pageToken)
      url.searchParams.set('pageToken', pageToken)
    }

    const response = await authorizedGet(url, accessToken, fetchImpl, signal)
    let body: unknown
    try {
      body = await response.json()
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) {
        throw new GoogleDrivePhotoError('aborted')
      }
      throw new GoogleDrivePhotoError('invalidResponse')
    }
    if (!isRecord(body) || !Array.isArray(body.files)) {
      throw new GoogleDrivePhotoError('invalidResponse')
    }
    if (
      body.incompleteSearch !== undefined &&
      typeof body.incompleteSearch !== 'boolean'
    ) {
      throw new GoogleDrivePhotoError('invalidResponse')
    }
    if (body.incompleteSearch === true) {
      throw new GoogleDrivePhotoError('incompleteSearch')
    }
    for (const item of body.files) {
      if (
        !isRecord(item) ||
        typeof item.id !== 'string' ||
        item.id.length === 0 ||
        typeof item.name !== 'string' ||
        typeof item.mimeType !== 'string' ||
        item.mimeType.length === 0
      ) {
        throw new GoogleDrivePhotoError('invalidResponse')
      }
      files.push({ id: item.id, name: item.name, mimeType: item.mimeType })
    }
    if (body.nextPageToken === undefined) return files
    if (
      typeof body.nextPageToken !== 'string' ||
      body.nextPageToken.length === 0
    ) {
      throw new GoogleDrivePhotoError('invalidResponse')
    }
    pageToken = body.nextPageToken
  }
}

async function findChildByName(
  folderId: string,
  name: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<DriveFile> {
  const children = await listChildFiles(
    folderId,
    accessToken,
    fetchImpl,
    signal,
  )
  const matches = [
    ...new Map(
      children
        .filter((child) => child.name === name)
        .map((child) => [child.id, child]),
    ).values(),
  ]
  if (matches.length === 0) throw new GoogleDrivePhotoError('pathNotFound')
  if (matches.length > 1) throw new GoogleDrivePhotoError('ambiguousPath')
  return matches[0]!
}

async function resolvePhotoFile(
  folderId: string,
  path: string,
  accessToken: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<DriveFile> {
  assertFolderId(folderId)
  const parts = validateGoogleDrivePhotoPath(path)
  throwIfAborted(signal)
  let currentFolderId = folderId

  for (const [index, part] of parts.entries()) {
    const child = await findChildByName(
      currentFolderId,
      part,
      accessToken,
      fetchImpl,
      signal,
    )
    if (index < parts.length - 1) {
      if (child.mimeType !== DRIVE_FOLDER_MIME_TYPE) {
        throw new GoogleDrivePhotoError('notFolder')
      }
      currentFolderId = child.id
    } else {
      return child
    }
  }
  throw new GoogleDrivePhotoError('pathNotFound')
}

export async function resolveGoogleDrivePhotoFileId(
  folderId: string,
  relativePath: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<string> {
  const file = await resolvePhotoFile(
    folderId,
    relativePath,
    accessToken,
    fetchImpl,
    signal,
  )
  return file.id
}

export async function loadGoogleDrivePhoto(
  folderId: string,
  relativePath: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<Blob> {
  const file = await resolvePhotoFile(
    folderId,
    relativePath,
    accessToken,
    fetchImpl,
    signal,
  )
  const url = new URL(`${DRIVE_API}/${encodeURIComponent(file.id)}`)
  url.searchParams.set('alt', 'media')
  url.searchParams.set('supportsAllDrives', 'true')
  const response = await authorizedGet(url, accessToken, fetchImpl, signal)
  const contentType = response.headers.get('content-type')
  if (!contentType) throw new GoogleDrivePhotoError('invalidContentType')
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase()
  if (!mediaType) throw new GoogleDrivePhotoError('invalidContentType')
  if (!allowedImageTypes.has(mediaType)) {
    throw new GoogleDrivePhotoError('unsupportedImageType')
  }
  try {
    const blob = await response.blob()
    return new Blob([await blob.arrayBuffer()], { type: mediaType })
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw new GoogleDrivePhotoError('aborted')
    }
    throw new GoogleDrivePhotoError('invalidResponse')
  }
}
