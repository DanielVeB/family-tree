import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadRecentDriveFiles,
  recentDriveFilesStorageKey,
  saveRecentDriveFile,
} from './recentDriveFiles'

function file(id: string, fileName = `${id}.json`) {
  return {
    fileId: id,
    fileName,
    link: `https://drive.google.com/file/d/${id}/view`,
  }
}

describe('recent Drive files', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(() => vi.restoreAllMocks())

  it('persists three most recently opened distinct files in order', () => {
    for (const id of ['one', 'two', 'three', 'four']) {
      expect(saveRecentDriveFile(file(id))).toBe(true)
    }
    expect(loadRecentDriveFiles().files).toEqual([
      file('four'),
      file('three'),
      file('two'),
    ])
    expect(
      saveRecentDriveFile({
        ...file('two', 'renamed.json'),
        link: '  https://drive.google.com/open?id=two  ',
      }),
    ).toBe(true)
    expect(loadRecentDriveFiles().files).toEqual([
      {
        ...file('two', 'renamed.json'),
        link: 'https://drive.google.com/open?id=two',
      },
      file('four'),
      file('three'),
    ])
  })

  it('ignores malformed data, invalid entries, and duplicates', () => {
    window.localStorage.setItem(recentDriveFilesStorageKey, '{')
    expect(loadRecentDriveFiles()).toEqual({ files: [], available: true })
    window.localStorage.setItem(
      recentDriveFilesStorageKey,
      JSON.stringify([
        null,
        {},
        file('one'),
        file('one'),
        { ...file('two'), link: 'https://example.com' },
        file('three'),
      ]),
    )
    expect(loadRecentDriveFiles().files).toEqual([file('one'), file('three')])
  })

  it('reports inaccessible storage without throwing', () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError')
    })
    expect(loadRecentDriveFiles()).toEqual({ files: [], available: false })
    expect(saveRecentDriveFile(file('one'))).toBe(false)
    vi.restoreAllMocks()
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError')
    })
    expect(saveRecentDriveFile(file('one'))).toBe(false)
  })

  it('remembers a Drive folder link', () => {
    const folder = {
      fileId: 'fictional-folder',
      fileName: 'Fictional folder',
      link: 'https://drive.google.com/drive/folders/fictional-folder',
    }
    expect(saveRecentDriveFile(folder)).toBe(true)
    expect(loadRecentDriveFiles().files).toEqual([folder])
  })
})
