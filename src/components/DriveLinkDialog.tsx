import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { loadRecentDriveFiles } from '../io/recentDriveFiles'

interface DriveLinkDialogProps {
  busy: boolean
  onOpen: (link: string) => void
  onCancel: () => void
}

export default function DriveLinkDialog({
  busy,
  onOpen,
  onCancel,
}: DriveLinkDialogProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const [link, setLink] = useState('')
  const [recent] = useState(loadRecentDriveFiles)

  useEffect(() => {
    const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches
    if (window.innerWidth < 1024 || isTouchDevice) {
      dialogRef.current?.focus()
    } else {
      inputRef.current?.focus()
    }
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onCancel()
      }
    }
    window.addEventListener('keydown', cancelOnEscape, true)
    return () => window.removeEventListener('keydown', cancelOnEscape, true)
  }, [onCancel])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onOpen(link)
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
    >
      <section
        ref={dialogRef}
        className="panel drive-link-dialog"
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby="drive-link-title"
      >
        <h2 id="drive-link-title">{t('driveLink.openTitle')}</h2>
        {!recent.available && (
          <p role="status">{t('driveLink.recentLoadError')}</p>
        )}
        {recent.files.length > 0 && (
          <div className="drive-link-dialog__recent">
            <h3>{t('driveLink.recentTitle')}</h3>
            <ul>
              {recent.files.map((file) => (
                <li key={file.fileId}>
                  <button
                    className="button button--ghost"
                    type="button"
                    onClick={() => onOpen(file.link)}
                    disabled={busy}
                  >
                    {recent.files.some(
                      (other) =>
                        other.fileId !== file.fileId &&
                        other.fileName === file.fileName,
                    )
                      ? `${file.fileName} (${file.fileId})`
                      : file.fileName}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <form onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="drive-link-input">{t('driveLink.label')}</label>
            <input
              id="drive-link-input"
              ref={inputRef}
              type="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              placeholder={t('driveLink.placeholder')}
              disabled={busy}
            />
          </div>
          <div className="form-actions">
            <button className="button button--primary" type="submit" disabled={busy}>
              {busy ? t('driveLink.opening') : t('driveLink.openAction')}
            </button>
            <button
              className="button button--ghost"
              type="button"
              onClick={onCancel}
              disabled={busy}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
