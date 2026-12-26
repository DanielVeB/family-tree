import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ZodError } from 'zod'
import {
  GoogleDrivePhotoError,
  validateGoogleDrivePhotoPath,
} from '../io/googleDrivePhotos'
import { formatPartialDate, isValidPartialDate } from '../model/dates'
import {
  deleteMemory,
  getDisplayName,
  isSpacerNode,
  TreeOperationError,
  updateMarriagePhotos,
  updatePersonPhotos,
  upsertMemory,
  type FamilyTree,
} from '../model/tree'
import { PhotoGalleryActions } from './PhotoGallery'
import { PhotoTiles } from './PhotoTiles'

interface PhotosDialogProps {
  tree: FamilyTree
  initialPersonId: string
  onChange: (tree: FamilyTree) => void
  onClose: () => void
  canUpload: boolean
  onUpload: (file: File) => Promise<string>
  canEdit: boolean
}

type Memory = NonNullable<FamilyTree['memories']>[number]
type UploadPhoto = (file: File) => Promise<string | undefined>

const acceptedPhotoTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
])

function isSupportedPhoto(file: File): boolean {
  if (acceptedPhotoTypes.has(file.type)) return true
  return !file.type && /\.(jpe?g|png|gif|webp)$/iu.test(file.name)
}

function isExpectedEditorError(error: unknown): boolean {
  return (
    error instanceof GoogleDrivePhotoError ||
    error instanceof TreeOperationError ||
    error instanceof ZodError
  )
}

function cleanPaths(paths: string[]): string[] {
  const cleaned = paths.map((path) => path.trim()).filter(Boolean)
  cleaned.forEach(validateGoogleDrivePhotoPath)
  return cleaned
}

function WeddingEditor({
  name,
  photos,
  onChange,
  canEdit,
  canUpload,
  uploading,
  onUpload,
}: {
  name: string
  photos: string[] | undefined
  onChange: (paths: string[]) => void
  canEdit: boolean
  canUpload: boolean
  uploading: boolean
  onUpload: UploadPhoto
}) {
  const { t } = useTranslation()
  return (
    <div className="photos-wedding">
      <PhotoTiles
        label={t('photos.wedding', { name })}
        paths={photos ?? []}
        limit={3}
        onChange={onChange}
        canEdit={canEdit}
        canUpload={canUpload}
        disabled={uploading}
        onUpload={onUpload}
      />
    </div>
  )
}

function MemoryEditor({
  tree,
  personId,
  memory,
  onChange,
  onCancel,
  uploading,
}: {
  tree: FamilyTree
  personId: string
  memory: Memory | null
  onChange: (tree: FamilyTree) => void
  onCancel: () => void
  uploading: boolean
}) {
  const { t } = useTranslation()
  const id = useId()
  const [title, setTitle] = useState(memory?.title ?? '')
  const [date, setDate] = useState(memory?.date ?? '')
  const [notes, setNotes] = useState(memory?.notes ?? '')
  const [personIds, setPersonIds] = useState(memory?.personIds ?? [personId])
  const [error, setError] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const cleanTitle = title.trim()
      const cleanDate = date.trim()
      if (!cleanTitle || !isValidPartialDate(cleanDate) || !personIds.length) {
        setError(true)
        return
      }
      const next: Memory = {
        ...memory,
        id: memory?.id ?? crypto.randomUUID(),
        title: cleanTitle,
        date: cleanDate,
        personIds,
      }
      if (notes.trim()) next.notes = notes.trim()
      else delete next.notes
      onChange(upsertMemory(tree, next))
      onCancel()
    } catch (error) {
      if (!isExpectedEditorError(error)) throw error
      setError(true)
    }
  }

  return (
    <form className="photos-memory-editor" onSubmit={submit} noValidate>
      <h4>{t(memory ? 'photos.editMemory' : 'photos.addMemory')}</h4>
      <div className="field">
        <label htmlFor={`${id}-title`}>{t('photos.memoryTitle')}</label>
        <input
          id={`${id}-title`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-date`}>{t('photos.memoryDate')}</label>
        <input
          id={`${id}-date`}
          value={date}
          aria-describedby={`${id}-date-hint`}
          onChange={(event) => setDate(event.target.value)}
        />
        <p id={`${id}-date-hint`}>{t('photos.memoryDateHint')}</p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-notes`}>{t('photos.memoryNotes')}</label>
        <textarea
          id={`${id}-notes`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
      <fieldset className="photos-people">
        <legend>{t('photos.memoryPeople')}</legend>
        {tree.nodes
          .filter((person) => !isSpacerNode(person))
          .map((person) => (
            <label key={person.id} className="photos-person-option">
              <input
                type="checkbox"
                checked={personIds.includes(person.id)}
                onChange={(event) =>
                  setPersonIds(
                    event.target.checked
                      ? [...personIds, person.id]
                      : personIds.filter((personId) => personId !== person.id),
                  )
                }
              />
              {getDisplayName(person)}
            </label>
          ))}
      </fieldset>
      {!memory && <p>{t('photos.saveMemoryFirst')}</p>}
      {error && <p role="alert">{t('photos.memoryInvalid')}</p>}
      <div className="form-actions">
        <button
          className="button button--primary"
          type="submit"
          disabled={uploading}
        >
          {t('photos.saveMemory')}
        </button>
        <button
          className="button button--ghost"
          type="button"
          disabled={uploading}
          onClick={onCancel}
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

export default function PhotosDialog({
  tree,
  initialPersonId,
  onChange,
  onClose,
  canUpload,
  onUpload,
  canEdit,
}: PhotosDialogProps) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const dialogRef = useRef<HTMLElement>(null)
  const deleteDialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const cancelDeleteRef = useRef<HTMLButtonElement>(null)
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null)
  const memoryTriggerRef = useRef<HTMLButtonElement | null>(null)
  const focusFrameRef = useRef<number | null>(null)
  const onCloseRef = useRef(onClose)
  const treeRef = useRef(tree)
  const mountedRef = useRef(true)
  const uploadingRef = useRef(false)
  const person = tree.nodes.find(({ id }) => id === initialPersonId)
  const [personError, setPersonError] = useState(false)
  const [weddingError, setWeddingError] = useState(false)
  const [memoryPhotoError, setMemoryPhotoError] = useState(false)
  const [editing, setEditing] = useState<{ id?: string } | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<'fileType' | 'upload' | null>(
    null,
  )
  const deletingRef = useRef(deleting)

  function scheduleFocus(target: () => void) {
    if (focusFrameRef.current !== null)
      cancelAnimationFrame(focusFrameRef.current)
    focusFrameRef.current = requestAnimationFrame(() => {
      focusFrameRef.current = null
      target()
    })
  }

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  useEffect(() => {
    treeRef.current = tree
  }, [tree])
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  useEffect(() => {
    deletingRef.current = deleting
  }, [deleting])
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    closeRef.current?.focus()
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (uploadingRef.current) return
        if (deletingRef.current) {
          setDeleting(null)
          scheduleFocus(() => deleteTriggerRef.current?.focus())
        } else onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const scope = deletingRef.current
        ? deleteDialogRef.current
        : dialogRef.current
      const controls = Array.from(
        scope?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled):not([tabindex="-1"]), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      )
        .filter((control) => !control.closest('[hidden]'))
        .sort((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
            ? -1
            : 1,
        )
      if (!controls.length) {
        event.preventDefault()
        scope?.focus()
        return
      }
      const current = controls.indexOf(document.activeElement as HTMLElement)
      if (event.shiftKey && current <= 0) {
        event.preventDefault()
        controls[controls.length - 1]?.focus()
      } else if (
        !event.shiftKey &&
        (current === controls.length - 1 || current === -1)
      ) {
        event.preventDefault()
        controls[0]?.focus()
      }
    }
    document.addEventListener('keydown', handleKey, true)
    return () => {
      document.removeEventListener('keydown', handleKey, true)
      if (focusFrameRef.current !== null)
        cancelAnimationFrame(focusFrameRef.current)
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  useEffect(() => {
    if (deleting) {
      if (focusFrameRef.current !== null) {
        cancelAnimationFrame(focusFrameRef.current)
        focusFrameRef.current = null
      }
      cancelDeleteRef.current?.focus()
    }
  }, [deleting])

  function uploadPhoto(file: File): Promise<string | undefined> {
    if (!isSupportedPhoto(file)) {
      setUploadError('fileType')
      return Promise.resolve(undefined)
    }
    if (!canUpload || uploadingRef.current) return Promise.resolve(undefined)

    uploadingRef.current = true
    setUploading(true)
    setUploadError(null)
    return Promise.resolve()
      .then(() => onUpload(file))
      .then(
        (path) => (mountedRef.current ? path : undefined),
        () => {
          if (mountedRef.current) setUploadError('upload')
          return undefined
        },
      )
      .finally(() => {
        uploadingRef.current = false
        if (mountedRef.current) setUploading(false)
      })
  }

  function savePersonPhotos(kind: 'profile' | 'birth', paths: string[]) {
    try {
      const current = treeRef.current
      const currentPerson = current.nodes.find(
        ({ id }) => id === initialPersonId,
      )
      if (!currentPerson) throw new TreeOperationError('unknownPerson')
      const photos = cleanPaths(paths)
      const next = updatePersonPhotos(
        current,
        initialPersonId,
        kind === 'profile' ? photos[0] : currentPerson.data.profilePhoto,
        kind === 'birth' ? photos : (currentPerson.data.birthPhotos ?? []),
      )
      treeRef.current = next
      onChange(next)
      setPersonError(false)
    } catch (error) {
      if (!isExpectedEditorError(error)) throw error
      setPersonError(true)
    }
  }

  function saveWeddingPhotos(partnerId: string, paths: string[]) {
    try {
      const next = updateMarriagePhotos(
        treeRef.current,
        initialPersonId,
        partnerId,
        cleanPaths(paths),
      )
      treeRef.current = next
      onChange(next)
      setWeddingError(false)
    } catch (error) {
      if (!isExpectedEditorError(error)) throw error
      setWeddingError(true)
    }
  }

  function saveMemoryPhotos(memoryId: string, paths: string[]) {
    try {
      const current = treeRef.current
      const memory = current.memories?.find(({ id }) => id === memoryId)
      if (!memory) throw new TreeOperationError('invalidMemory')
      const photos = cleanPaths(paths)
      const next = { ...memory }
      if (photos.length) next.photos = photos
      else delete next.photos
      const updated = upsertMemory(current, next)
      treeRef.current = updated
      onChange(updated)
      setMemoryPhotoError(false)
    } catch (error) {
      if (!isExpectedEditorError(error)) throw error
      setMemoryPhotoError(true)
    }
  }

  const memories = (tree.memories ?? []).filter((memory) =>
    memory.personIds.includes(initialPersonId),
  )
  const memoryUploadsEnabled = canUpload
  const partners = tree.edges.filter(
    (edge) =>
      edge.type === 'marriage' &&
      (edge.from === initialPersonId || edge.to === initialPersonId),
  )

  return (
    <div className="dialog-backdrop photos-backdrop">
      <section
        ref={dialogRef}
        className="panel photos-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
      >
        <div className="photos-dialog-content" inert={!!deleting}>
          <header className="photos-dialog__header">
            <h2 id={`${id}-title`}>{t('photos.title')}</h2>
            <button
              ref={closeRef}
              type="button"
              className="button button--ghost photos-close"
              onClick={onClose}
              disabled={uploading}
            >
              {t('close')}
            </button>
          </header>
          {uploadError && (
            <p role="alert">
              {t(
                uploadError === 'fileType'
                  ? 'photos.fileTypeError'
                  : 'photos.uploadError',
              )}
            </p>
          )}
          {uploading && <p role="status">{t('photos.uploading')}</p>}
          {memoryUploadsEnabled && <p>{t('photos.uploadHint')}</p>}
          {!canEdit && <p>{t('photos.readOnly')}</p>}
          {canEdit && !canUpload && <p>{t('photos.uploadUnavailable')}</p>}
          <PhotoGalleryActions />
          {person && (
            <>
              <section className="photos-person-section">
                <h3>{getDisplayName(person)}</h3>
                <div className="photos-person">
                  <PhotoTiles
                    label={t('photos.profile')}
                    paths={
                      person.data.profilePhoto ? [person.data.profilePhoto] : []
                    }
                    limit={1}
                    onChange={(paths) => savePersonPhotos('profile', paths)}
                    canEdit={canEdit}
                    canUpload={memoryUploadsEnabled}
                    disabled={uploading}
                    onUpload={uploadPhoto}
                  />
                  <PhotoTiles
                    label={t('photos.birth')}
                    paths={person.data.birthPhotos ?? []}
                    limit={3}
                    onChange={(paths) => savePersonPhotos('birth', paths)}
                    canEdit={canEdit}
                    canUpload={memoryUploadsEnabled}
                    disabled={uploading}
                    onUpload={uploadPhoto}
                  />
                  {personError && <p role="alert">{t('photos.invalid')}</p>}
                </div>
              </section>
              {weddingError && <p role="alert">{t('photos.invalid')}</p>}
              {partners.map((edge) => {
                if (edge.type !== 'marriage') return null
                const partnerId =
                  edge.from === initialPersonId ? edge.to : edge.from
                const partner = tree.nodes.find(({ id }) => id === partnerId)
                return (
                  partner && (
                    <WeddingEditor
                      key={partnerId}
                      name={getDisplayName(partner)}
                      photos={edge.photos}
                      onChange={(paths) => saveWeddingPhotos(partnerId, paths)}
                      canEdit={canEdit}
                      canUpload={memoryUploadsEnabled}
                      uploading={uploading}
                      onUpload={uploadPhoto}
                    />
                  )
                )
              })}
              <section className="photos-memories">
                <h3>{t('photos.memory')}</h3>
                {memoryPhotoError && <p role="alert">{t('photos.invalid')}</p>}
                <ul>
                  {memories.map((memory) => (
                    <li key={memory.id}>
                      <span
                        id={`${id}-memory-${encodeURIComponent(memory.id)}`}
                      >
                        {memory.title}
                      </span>
                      <p>
                        <time dateTime={memory.date}>
                          {formatPartialDate(memory.date, i18n.language)}
                        </time>
                      </p>
                      {memory.notes && <p>{memory.notes}</p>}
                      <PhotoTiles
                        label={t('photos.memoryPhotosFor', {
                          title: memory.title,
                        })}
                        paths={memory.photos ?? []}
                        limit={3}
                        canEdit={canEdit}
                        canUpload={memoryUploadsEnabled}
                        disabled={uploading || editing !== null}
                        onChange={(paths) => saveMemoryPhotos(memory.id, paths)}
                        onUpload={uploadPhoto}
                      />
                      {canEdit && (
                        <>
                          <button
                            id={`${id}-edit-${encodeURIComponent(memory.id)}`}
                            className="button button--ghost"
                            type="button"
                            disabled={uploading || editing !== null}
                            onClick={(event) => {
                              memoryTriggerRef.current = event.currentTarget
                              setEditing({ id: memory.id })
                            }}
                            aria-labelledby={`${id}-edit-${encodeURIComponent(memory.id)} ${id}-memory-${encodeURIComponent(memory.id)}`}
                          >
                            {t('photos.editMemory')}
                          </button>
                          <button
                            id={`${id}-remove-${encodeURIComponent(memory.id)}`}
                            className="button button--ghost"
                            type="button"
                            disabled={uploading || editing !== null}
                            onClick={(event) => {
                              deleteTriggerRef.current = event.currentTarget
                              setDeleting(memory.id)
                              setDeleteError(false)
                            }}
                            aria-labelledby={`${id}-remove-${encodeURIComponent(memory.id)} ${id}-memory-${encodeURIComponent(memory.id)}`}
                          >
                            {t('photos.deleteMemory')}
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
                {canEdit && editing === null && (
                  <button
                    className="button button--ghost"
                    type="button"
                    disabled={uploading}
                    onClick={(event) => {
                      memoryTriggerRef.current = event.currentTarget
                      setEditing({})
                    }}
                  >
                    {t('photos.addMemory')}
                  </button>
                )}
                {canEdit && editing !== null && (
                  <MemoryEditor
                    key={editing.id ?? ''}
                    tree={tree}
                    personId={initialPersonId}
                    memory={
                      editing.id === undefined
                        ? null
                        : (tree.memories?.find(
                            (memory) => memory.id === editing.id,
                          ) ?? null)
                    }
                    onChange={onChange}
                    uploading={uploading}
                    onCancel={() => {
                      setEditing(null)
                      scheduleFocus(() => {
                        if (memoryTriggerRef.current?.isConnected)
                          memoryTriggerRef.current.focus()
                        else closeRef.current?.focus()
                      })
                    }}
                  />
                )}
              </section>
            </>
          )}
        </div>
        {deleting && (
          <div
            ref={deleteDialogRef}
            tabIndex={-1}
            className="photos-delete-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={`${id}-delete-title`}
          >
            <p id={`${id}-delete-title`}>{t('photos.deleteMemoryConfirm')}</p>
            {deleteError && <p role="alert">{t('photos.invalid')}</p>}
            <div className="form-actions">
              <button
                ref={cancelDeleteRef}
                type="button"
                className="button button--ghost"
                disabled={uploading}
                onClick={() => {
                  setDeleting(null)
                  scheduleFocus(() => deleteTriggerRef.current?.focus())
                }}
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                className="button button--primary"
                disabled={uploading}
                onClick={() => {
                  try {
                    onChange(deleteMemory(tree, deleting))
                    if (editing?.id === deleting) setEditing(null)
                    setDeleting(null)
                    scheduleFocus(() => closeRef.current?.focus())
                  } catch (error) {
                    if (!isExpectedEditorError(error)) throw error
                    setDeleteError(true)
                  }
                }}
              >
                {t('deleteConfirm')}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
