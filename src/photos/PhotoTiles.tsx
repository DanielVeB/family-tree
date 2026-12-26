import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { GalleryPhoto } from './PhotoGallery'

export function PhotoTiles({
  label,
  paths,
  limit,
  canEdit,
  canUpload,
  disabled,
  onChange,
  onUpload,
}: {
  label: string
  paths: string[]
  limit: number
  canEdit: boolean
  canUpload: boolean
  disabled: boolean
  onChange: (paths: string[]) => void
  onUpload: (file: File) => Promise<string | undefined>
}) {
  const { t } = useTranslation()
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const pathsRef = useRef(paths)

  useEffect(() => {
    pathsRef.current = paths
  }, [paths])

  async function addPhoto(file: File) {
    const path = await onUpload(file)
    if (path && pathsRef.current.length < limit)
      onChange([...pathsRef.current, path])
  }

  return (
    <div className="photo-tiles" role="group" aria-labelledby={id}>
      <span className="photo-tiles__label" id={id}>
        {label}
      </span>
      <div className="photo-tiles__grid">
        {paths.map((path, index) => (
          <div className="photo-tiles__photo" key={`${index}-${path}`}>
            <GalleryPhoto path={path} index={index} />
            {canEdit && (
              <button
                type="button"
                className="photo-tiles__remove"
                aria-label={t('photos.removePhoto', {
                  number: index + 1,
                  label,
                })}
                disabled={disabled}
                onClick={() => onChange(paths.filter((_, i) => i !== index))}
              >
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
        ))}
        {canEdit && canUpload && paths.length < limit && (
          <>
            <button
              type="button"
              className="photo-tiles__add"
              aria-label={t('photos.addPhotoTo', { label })}
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
            >
              <span aria-hidden="true">+</span>
              <span>{t('photos.addPhoto')}</span>
            </button>
            <input
              ref={inputRef}
              className="visually-hidden"
              type="file"
              tabIndex={-1}
              aria-label={t('photos.addPhotoTo', { label })}
              accept="image/jpeg,image/png,image/gif,image/webp"
              disabled={disabled}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void addPhoto(file)
              }}
            />
          </>
        )}
      </div>
      {canEdit && (
        <p className="photo-tiles__count">
          {t('photos.photoCount', { count: paths.length, limit })}
        </p>
      )}
    </div>
  )
}
