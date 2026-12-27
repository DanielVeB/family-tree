import { describe, expect, it } from 'vitest'
import {
  createEmptyTree,
  deleteMemory,
  deletePerson,
  isSafePhotoPath,
  TreeOperationError,
  TreeSchema,
  updateMarriagePhotos,
  updatePersonPhotos,
  updatePhotoFolder,
  upsertMemory,
  type FamilyTree,
  type Memory,
} from './tree'
import { parseTreeFile, parseTreeFileDetailed } from '../io/importTree'
import { serializeTree } from '../io/exportTree'

const makeTree = (): FamilyTree => ({
  ...createEmptyTree(),
  futureTree: 'kept',
  nodes: [
    {
      id: 'a',
      data: { firstName: 'Anna', futurePerson: true },
      metaData: { layer: 0, order: 0 },
    },
    { id: 'b', data: { firstName: 'Jan' }, metaData: { layer: 0, order: 1 } },
  ],
  edges: [{ from: 'a', to: 'b', type: 'marriage', futureEdge: 1 }],
})

const memory: Memory = {
  id: 'memory-a',
  title: 'Wycieczka',
  date: '2000-02-29',
  personIds: ['a', 'b'],
  photos: ['folder/zdjęcie.jpg'],
  futureMemory: 'kept',
}

describe('photo and memory model', () => {
  it.each([
    '',
    '/x',
    'C:/x',
    'a//b',
    './a',
    'a/../b',
    'a\\b',
    'a/\u0000b',
    'https://example.com/a',
  ])('rejects unsafe path %j', (path) =>
    expect(isSafePhotoPath(path)).toBe(false),
  )

  it.each(['photo.jpg', 'folder/zdjęcie 1.jpg', "album/O'Brien.jpg"])(
    'accepts a safe relative path %j',
    (path) => expect(isSafePhotoPath(path)).toBe(true),
  )

  it('updates and clears photo references without changing other fields', () => {
    const original = makeTree()
    const folder = updatePhotoFolder(original, 'folder-id')
    const person = updatePersonPhotos(folder, 'a', 'profile.jpg', [
      'birth/1.jpg',
      '2.jpg',
    ])
    const marriage = updateMarriagePhotos(person, 'b', 'a', ['wedding.jpg'])
    expect(original.photoFolderId).toBeUndefined()
    expect(marriage.nodes[0]!.data).toMatchObject({
      profilePhoto: 'profile.jpg',
      birthPhotos: ['birth/1.jpg', '2.jpg'],
      futurePerson: true,
    })
    expect(marriage.edges[0]).toMatchObject({
      photos: ['wedding.jpg'],
      futureEdge: 1,
    })
    expect(updateMarriagePhotos(marriage, 'a', 'b', ['wedding.jpg'])).toBe(
      marriage,
    )
    const clearedPerson = updatePersonPhotos(marriage, 'a', undefined, [])
    const clearedMarriage = updateMarriagePhotos(clearedPerson, 'a', 'b', [])
    const cleared = updatePhotoFolder(clearedMarriage, undefined)
    expect(cleared.nodes[0]!.data).not.toHaveProperty('profilePhoto')
    expect(cleared.nodes[0]!.data).not.toHaveProperty('birthPhotos')
    expect(cleared.edges[0]).not.toHaveProperty('photos')
    expect(cleared).not.toHaveProperty('photoFolderId')
    expect(TreeSchema.safeParse(cleared).success).toBe(true)
  })

  it('rejects invalid photo values and unknown people or marriages atomically', () => {
    const tree = makeTree()
    expect(() => updatePhotoFolder(tree, '../folder')).toThrowError(
      new TreeOperationError('invalidPhoto'),
    )
    expect(() => updatePersonPhotos(tree, 'a', '../file', [])).toThrowError(
      new TreeOperationError('invalidPhoto'),
    )
    expect(() =>
      updatePersonPhotos(tree, 'a', undefined, ['1', '2', '3', '4']),
    ).toThrowError(new TreeOperationError('invalidPhoto'))
    expect(() =>
      updatePersonPhotos(tree, 'missing', undefined, []),
    ).toThrowError(new TreeOperationError('unknownPerson'))
    expect(() => updateMarriagePhotos(tree, 'a', 'missing', [])).toThrowError(
      new TreeOperationError('unknownMarriage'),
    )
    expect(tree.nodes[0]!.data).not.toHaveProperty('profilePhoto')
  })

  it('upserts, edits and deletes memories while retaining unknown fields', () => {
    const tree = makeTree()
    const created = upsertMemory(tree, memory)
    memory.personIds.push('changed-outside')
    expect(created.memories![0]!.personIds).toEqual(['a', 'b'])
    memory.personIds.pop()
    const updated = upsertMemory(created, {
      id: memory.id,
      title: 'Nowa nazwa',
      date: '2001',
      personIds: ['a'],
    })
    expect(updated.memories).toEqual([
      {
        id: memory.id,
        title: 'Nowa nazwa',
        date: '2001',
        personIds: ['a'],
        futureMemory: 'kept',
      },
    ])
    expect(deleteMemory(updated, memory.id).memories).toEqual([])
    expect(() => deleteMemory(updated, 'missing')).toThrowError(
      new TreeOperationError('unknownMemory'),
    )
  })

  it('validates memory IDs, references, dates, title and photo limits', () => {
    const tree = makeTree()
    for (const invalid of [
      { ...memory, id: '' },
      { ...memory, title: '  ' },
      { ...memory, date: '2001-02-29' },
      { ...memory, personIds: [] },
      { ...memory, personIds: ['missing'] },
      { ...memory, personIds: ['a', 'a'] },
      { ...memory, photos: ['1', '2', '3', '4'] },
      { ...memory, photos: ['../x'] },
    ]) {
      expect(() => upsertMemory(tree, invalid)).toThrowError(
        new TreeOperationError('invalidMemory'),
      )
      expect(
        TreeSchema.safeParse({ ...tree, memories: [invalid] }).success,
      ).toBe(false)
    }
    expect(
      TreeSchema.safeParse({ ...tree, memories: [memory, memory] }).success,
    ).toBe(false)
  })

  it('removes a deleted person from memories and drops orphaned memories', () => {
    const tree = upsertMemory(upsertMemory(makeTree(), memory), {
      id: 'only-a',
      title: 'Wspomnienie',
      date: '2002',
      personIds: ['a'],
    })
    const deleted = deletePerson(tree, 'a')
    expect(deleted.memories).toEqual([{ ...memory, personIds: ['b'] }])
    expect(tree.memories).toHaveLength(2)
    expect(TreeSchema.safeParse(deleted).success).toBe(true)
  })

  it('round-trips version 2 fields and unknown fields including memory extras', () => {
    const tree = upsertMemory(
      updateMarriagePhotos(
        updatePersonPhotos(
          updatePhotoFolder(makeTree(), 'folder-id'),
          'a',
          'profile.jpg',
          ['birth.jpg'],
        ),
        'b',
        'a',
        ['wedding.jpg'],
      ),
      memory,
    )
    expect(parseTreeFile(serializeTree(tree))).toEqual({ ok: true, tree })
  })

  it('preserves version 1 on import, upgrades on change and reports field conflicts', () => {
    const old = { ...makeTree(), version: 1 }
    expect(parseTreeFile(JSON.stringify(old))).toEqual({
      ok: true,
      tree: old,
    })
    expect(updatePhotoFolder(old as FamilyTree, 'folder-id').version).toBe(2)
    for (const collision of [
      { ...old, memories: 'previous extension' },
      { ...old, photoFolderId: 'previous extension' },
      {
        ...old,
        nodes: [
          { ...old.nodes[0], data: { firstName: 'Anna', profilePhoto: 42 } },
        ],
      },
      {
        ...old,
        nodes: [
          { ...old.nodes[0], data: { firstName: 'Anna', birthPhotos: [] } },
        ],
      },
      { ...old, edges: [{ ...old.edges[0], photos: [] }] },
    ]) {
      expect(parseTreeFileDetailed(JSON.stringify(collision))).toEqual({
        ok: false,
        reason: 'migrationConflict',
      })
    }
  })
})
