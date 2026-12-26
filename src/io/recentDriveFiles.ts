import { parseGoogleDriveFileId } from './googleDrive'
import { parseGoogleDriveFolderId } from './googleDrivePhotos'

export interface RecentDriveFile {
  fileId: string
  fileName: string
  link: string
}

export const recentDriveFilesStorageKey = 'family-tree-recent-drive-files'
const limit = 3

function isRecentDriveFile(value: unknown): value is RecentDriveFile {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.fileId === 'string' &&
    typeof entry.fileName === 'string' &&
    entry.fileName.trim().length > 0 &&
    typeof entry.link === 'string' &&
    (parseGoogleDriveFileId(entry.link) === entry.fileId ||
      parseGoogleDriveFolderId(entry.link) === entry.fileId)
  )
}

export function loadRecentDriveFiles(): {
  files: RecentDriveFile[]
  available: boolean
} {
  let stored: string | null
  try {
    stored = window.localStorage.getItem(recentDriveFilesStorageKey)
  } catch {
    return { files: [], available: false }
  }
  if (stored === null) return { files: [], available: true }

  let parsed: unknown
  try {
    parsed = JSON.parse(stored)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return { files: [], available: true }
  }
  if (!Array.isArray(parsed)) return { files: [], available: true }

  const files: RecentDriveFile[] = []
  for (const entry of parsed) {
    if (
      isRecentDriveFile(entry) &&
      !files.some((file) => file.fileId === entry.fileId)
    ) {
      files.push(entry)
      if (files.length === limit) break
    }
  }
  return { files, available: true }
}

export function saveRecentDriveFile(file: RecentDriveFile): boolean {
  const recent = loadRecentDriveFiles()
  if (!recent.available) return false
  const files = [
    { ...file, link: file.link.trim() },
    ...recent.files.filter((entry) => entry.fileId !== file.fileId),
  ].slice(0, limit)
  try {
    window.localStorage.setItem(
      recentDriveFilesStorageKey,
      JSON.stringify(files),
    )
    return true
  } catch {
    return false
  }
}
