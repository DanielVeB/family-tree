import {
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ZodError } from 'zod'
import {
  GoogleDrivePhotoError,
  validateGoogleDrivePhotoPath,
} from '../io/googleDrivePhotos'
import { isValidPartialDate } from '../model/dates'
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
import { PhotoGallery } from './PhotoGallery'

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

function pathsForFields(paths: string[] | undefined): string[] {
  return Array.from({ length: 3 }, (_, index) => paths?.[index] ?? '')
}

function cleanPaths(paths: string[]): string[] {
  const cleaned = paths.map((path) => path.trim()).filter(Boolean)
  cleaned.forEach(validateGoogleDrivePhotoPath)
  return cleaned
}

function PathFields({
  legend,
  paths,
  onChange,
  canUpload,
  uploading,
  onUpload,
}: {
  legend: string
  paths: string[]
  onChange: Dispatch<SetStateAction<string[]>>
  canUpload: boolean
  uploading: boolean
  onUpload: UploadPhoto
}) {
  const { t } = useTranslation()
  const id = useId()
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  async function uploadPath(file: File, index: number) {
    const path = await onUpload(file)
    if (!mountedRef.current || !path) return
    onChange((current) =>
      current.map((item, currentIndex) =>
        currentIndex === index ? path : item,
      ),
    )
  }

  return (
    <fieldset className="photos-paths">
      <legend>{legend}</legend>
      <p id={`${id}-hint`}>{t('photos.pathHint')}</p>
      {paths.map((path, index) => (
        <div key={index}>
          <div className="field">
            <label id={`${id}-${index}-label`} htmlFor={`${id}-${index}`}>
              {t('photos.path', { number: index + 1 })}
            </label>
            <input
              id={`${id}-${index}`}
              value={path}
              aria-describedby={`${id}-hint`}
              onChange={(event) =>
                onChange((current) =>
                  current.map((item, i) =>
                    i === index ? event.target.value : item,
                  ),
                )
              }
            />
          </div>
          {canUpload && (
            <div className="photos-upload">
              <label
                className="button button--ghost"
                htmlFor={`${id}-${index}-upload`}
              >
                {uploading ? t('photos.uploading') : t('photos.upload')}
              </label>
              <input
                id={`${id}-${index}-upload`}
                className="visually-hidden"
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                disabled={uploading}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0]
                  event.currentTarget.value = ''
                  if (file) void uploadPath(file, index)
                }}
              />
            </div>
          )}
        </div>
      ))}
    </fieldset>
  )
}

function WeddingEditor({
  tree,
  personId,
  partnerId,
  name,
  photos,
  onChange,
  canUpload,
  uploading,
  onUpload,
}: {
  tree: FamilyTree
  personId: string
  partnerId: string
  name: string
  photos: string[] | undefined
  onChange: (tree: FamilyTree) => void
  canUpload: boolean
  uploading: boolean
  onUpload: UploadPhoto
}) {
  const { t } = useTranslation()
  const [paths, setPaths] = useState(() => pathsForFields(photos))
  const [error, setError] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      onChange(
        updateMarriagePhotos(tree, personId, partnerId, cleanPaths(paths)),
      )
      setError(false)
    } catch (error) {
      if (!isExpectedEditorError(error)) throw error
      setError(true)
    }
  }

  return (
    <form className="photos-wedding" onSubmit={submit} noValidate>
      <PathFields
        legend={t('photos.wedding', { name })}
        paths={paths}
        onChange={setPaths}
        canUpload={canUpload}
        uploading={uploading}
        onUpload={onUpload}
      />
      {error && <p role="alert">{t('photos.invalid')}</p>}
      <button
        className="button button--ghost"
        type="submit"
        disabled={uploading}
      >
        {t('photos.saveWedding')}
      </button>
    </form>
  )
}

function MemoryEditor({
  tree,
  personId,
  memory,
  onChange,
  onCancel,
  canUpload,
  uploading,
  onUpload,
}: {
  tree: FamilyTree
  personId: string
  memory: Memory | null
  onChange: (tree: FamilyTree) => void
  onCancel: () => void
  canUpload: boolean
  uploading: boolean
  onUpload: UploadPhoto
}) {
  const { t } = useTranslation()
  const id = useId()
  const [title, setTitle] = useState(memory?.title ?? '')
  const [date, setDate] = useState(memory?.date ?? '')
  const [notes, setNotes] = useState(memory?.notes ?? '')
  const [personIds, setPersonIds] = useState(memory?.personIds ?? [personId])
  const [paths, setPaths] = useState(() => pathsForFields(memory?.photos))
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
      const photos = cleanPaths(paths)
      const next: Memory = {
        ...memory,
        id: memory?.id ?? crypto.randomUUID(),
        title: cleanTitle,
        date: cleanDate,
        personIds,
      }
      if (notes.trim()) next.notes = notes.trim()
      else delete next.notes
      if (photos.length) next.photos = photos
      else delete next.photos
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
      <PathFields
        legend={t('photos.memoryPhotos')}
        paths={paths}
        onChange={setPaths}
        canUpload={canUpload}
        uploading={uploading}
        onUpload={onUpload}
      />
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
  const { t } = useTranslation()
  const id = useId()
  const dialogRef = useRef<HTMLElement>(null)
  const deleteDialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const cancelDeleteRef = useRef<HTMLButtonElement>(null)
  const deleteTriggerRef = useRef<HTMLButtonElement | null>(null)
  const memoryTriggerRef = useRef<HTMLButtonElement | null>(null)
  const focusFrameRef = useRef<number | null>(null)
  const onCloseRef = useRef(onClose)
  const mountedRef = useRef(true)
  const uploadingRef = useRef(false)
  const person = tree.nodes.find(({ id }) => id === initialPersonId)
  const [profile, setProfile] = useState(person?.data.profilePhoto ?? '')
  const [birth, setBirth] = useState(() =>
    pathsForFields(person?.data.birthPhotos),
  )
  const [personError, setPersonError] = useState(false)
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
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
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

  async function uploadProfile(file: File) {
    const path = await uploadPhoto(file)
    if (path && mountedRef.current) setProfile(path)
  }

  function savePerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const profilePath = profile.trim()
      if (profilePath) validateGoogleDrivePhotoPath(profilePath)
      onChange(
        updatePersonPhotos(
          tree,
          initialPersonId,
          profilePath || undefined,
          cleanPaths(birth),
        ),
      )
      setPersonError(false)
    } catch (error) {
      if (!isExpectedEditorError(error)) throw error
      setPersonError(true)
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
          <h2 id={`${id}-title`}>{t('photos.title')}</h2>
          <button
            ref={closeRef}
            type="button"
            className="button button--ghost photos-close"
            onClick={onClose}
          >
            {t('close')}
          </button>
          {uploadError && (
            <p role="alert">
              {t(
                uploadError === 'fileType'
                  ? 'photos.fileTypeError'
                  : 'photos.uploadError',
              )}
            </p>
          )}
          {memoryUploadsEnabled && <p>{t('photos.uploadHint')}</p>}
          {!canEdit && <p>{t('photos.readOnly')}</p>}
          {person && (
            <>
              <h3>{t('photos.person')}</h3>
              <p>{getDisplayName(person)}</p>
              {canEdit && (
                <form
                  className="photos-person"
                  onSubmit={savePerson}
                  noValidate
                >
                  <div className="field">
                    <label htmlFor={`${id}-profile`}>
                      {t('photos.profile')}
                    </label>
                    <input
                      id={`${id}-profile`}
                      value={profile}
                      onChange={(event) => setProfile(event.target.value)}
                    />
                  </div>
                  {memoryUploadsEnabled && (
                    <div className="photos-upload">
                      <label
                        className="button button--ghost"
                        htmlFor={`${id}-profile-upload`}
                      >
                        {uploading ? t('photos.uploading') : t('photos.upload')}
                      </label>
                      <input
                        id={`${id}-profile-upload`}
                        className="visually-hidden"
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp"
                        disabled={uploading}
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0]
                          event.currentTarget.value = ''
                          if (file) void uploadProfile(file)
                        }}
                      />
                    </div>
                  )}
                  <PathFields
                    legend={t('photos.birth')}
                    paths={birth}
                    onChange={setBirth}
                    canUpload={memoryUploadsEnabled}
                    uploading={uploading}
                    onUpload={uploadPhoto}
                  />
                  {personError && <p role="alert">{t('photos.invalid')}</p>}
                  <button
                    type="submit"
                    className="button button--ghost"
                    disabled={uploading}
                  >
                    {t('photos.savePerson')}
                  </button>
                </form>
              )}
              {canEdit &&
                partners.map((edge) => {
                  if (edge.type !== 'marriage') return null
                  const partnerId =
                    edge.from === initialPersonId ? edge.to : edge.from
                  const partner = tree.nodes.find(({ id }) => id === partnerId)
                  return (
                    partner && (
                      <WeddingEditor
                        key={partnerId}
                        tree={tree}
                        personId={initialPersonId}
                        partnerId={partnerId}
                        name={getDisplayName(partner)}
                        photos={edge.photos}
                        onChange={onChange}
                        canUpload={memoryUploadsEnabled}
                        uploading={uploading}
                        onUpload={uploadPhoto}
                      />
                    )
                  )
                })}
              <section className="photos-memories">
                <h3>{t('photos.memory')}</h3>
                <ul>
                  {memories.map((memory) => (
                    <li key={memory.id}>
                      <span
                        id={`${id}-memory-${encodeURIComponent(memory.id)}`}
                      >
                        {memory.title}
                      </span>
                      {canEdit ? (
                        <>
                          <button
                            id={`${id}-edit-${encodeURIComponent(memory.id)}`}
                            className="button button--ghost"
                            type="button"
                            disabled={uploading}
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
                            disabled={uploading}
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
                      ) : (
                        <div>
                          <p>
                            <time dateTime={memory.date}>{memory.date}</time>
                          </p>
                          {memory.notes && <p>{memory.notes}</p>}
                          <PhotoGallery paths={memory.photos ?? []} />
                        </div>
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
                    canUpload={memoryUploadsEnabled}
                    uploading={uploading}
                    onUpload={uploadPhoto}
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
