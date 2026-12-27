import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { GoogleDrivePhotoError } from '../io/googleDrivePhotos'
import {
  getTimelineCollageLayout,
  getTimelinePhotoPlacement,
  type PhotoDimensions,
} from './timelineCollage'

interface PhotoContextValue {
  configured: boolean
  connected: boolean
  load: (path: string) => { promise: Promise<string>; release: () => void }
  invalidate: (path: string) => void
  connect: () => void
  retry: () => void
  attempt: number
}

const PhotoContext = createContext<PhotoContextValue | null>(null)

function createPhotoLoader(
  folderId: string | undefined,
  token: string | undefined,
  loadPhoto: (
    folderId: string,
    path: string,
    token: string,
    signal: AbortSignal,
  ) => Promise<Blob>,
) {
  type Entry = {
    promise: Promise<string>
    users: number
    controller: AbortController
    url?: string
    releaseTimer?: number
  }
  const cache = new Map<string, Entry>()
  const urls = new Set<string>()
  const queue: Array<() => void> = []
  let active = 0
  let disposed = false
  let releaseTimer: number | undefined

  function next() {
    while (!disposed && active < 4 && queue.length > 0) {
      active += 1
      queue.shift()?.()
    }
  }

  function load(path: string) {
    let entry = cache.get(path)
    if (!entry) {
      let resolvePromise: (url: string) => void = () => {}
      let rejectPromise: (error: unknown) => void = () => {}
      const promise = new Promise<string>((resolve, reject) => {
        resolvePromise = resolve
        rejectPromise = reject
      })
      entry = { promise, users: 0, controller: new AbortController() }
      const current = entry
      cache.set(path, current)
      if (!folderId || !token || disposed) {
        cache.delete(path)
        rejectPromise(new Error('photoUnavailable'))
      } else {
        queue.push(() => {
          if (disposed || cache.get(path) !== current) {
            rejectPromise(new Error('photoUnavailable'))
            active -= 1
            next()
            return
          }
          Promise.resolve()
            .then(() =>
              loadPhoto(folderId, path, token, current.controller.signal),
            )
            .then((blob) => {
              if (disposed || cache.get(path) !== current) {
                throw new Error('photoUnavailable')
              }
              const url = URL.createObjectURL(blob)
              current.url = url
              urls.add(url)
              resolvePromise(url)
            })
            .catch((error: unknown) => {
              if (cache.get(path) === current) cache.delete(path)
              rejectPromise(error)
            })
            .finally(() => {
              active -= 1
              next()
            })
        })
        next()
      }
    }
    const current = entry
    if (current.releaseTimer !== undefined)
      window.clearTimeout(current.releaseTimer)
    current.users += 1
    return {
      promise: current.promise,
      release() {
        current.users -= 1
        if (current.users > 0) return
        current.releaseTimer = window.setTimeout(() => {
          if (current.users > 0) return
          if (cache.get(path) === current) cache.delete(path)
          current.controller.abort()
          if (current.url && urls.delete(current.url)) {
            URL.revokeObjectURL(current.url)
          }
        }, 0)
      },
    }
  }

  return {
    load,
    invalidate(path: string) {
      const current = cache.get(path)
      if (!current) return
      cache.delete(path)
      current.controller.abort()
      if (current.url && urls.delete(current.url)) {
        URL.revokeObjectURL(current.url)
      }
    },
    retain() {
      if (releaseTimer !== undefined) window.clearTimeout(releaseTimer)
    },
    release() {
      releaseTimer = window.setTimeout(() => {
        disposed = true
        cache.forEach((entry) => entry.controller.abort())
        urls.forEach((url) => URL.revokeObjectURL(url))
        urls.clear()
      }, 0)
    },
  }
}

export function PhotoProvider({
  folderId,
  token,
  loadPhoto,
  onConnect,
  children,
}: {
  folderId: string | undefined
  token: string | undefined
  loadPhoto: (
    folderId: string,
    path: string,
    token: string,
    signal: AbortSignal,
  ) => Promise<Blob>
  onConnect: () => void
  children: ReactNode
}) {
  const [attempt, setAttempt] = useState(0)
  const loader = useMemo(
    () => createPhotoLoader(folderId, token, loadPhoto),
    [folderId, token, loadPhoto],
  )

  useEffect(() => {
    loader.retain()
    return () => loader.release()
  }, [loader])

  const value = useMemo(
    () => ({
      configured: Boolean(folderId),
      connected: Boolean(folderId && token),
      load: loader.load,
      invalidate: loader.invalidate,
      connect: onConnect,
      retry: () => setAttempt((current) => current + 1),
      attempt,
    }),
    [folderId, token, loader, onConnect, attempt],
  )

  return <PhotoContext.Provider value={value}>{children}</PhotoContext.Provider>
}

function usePhoto(path: string | undefined) {
  const context = useContext(PhotoContext)
  const load = context?.load
  const connected = context?.connected
  const attempt = context?.attempt
  const element = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  const [result, setResult] = useState<{
    path: string
    load: PhotoContextValue['load']
    source?: string
    error?: string
  }>()

  useEffect(() => {
    const target = element.current
    if (!target || !path) return
    if (typeof IntersectionObserver === 'undefined') {
      const timer = window.setTimeout(() => setVisible(true), 0)
      return () => window.clearTimeout(timer)
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) setVisible(true)
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [path])

  useEffect(() => {
    if (!visible || !path || !connected || !load || attempt === undefined)
      return
    let cancelled = false
    const photo = load(path)
    photo.promise.then(
      (url) => {
        if (!cancelled) {
          setResult({ path, load, source: url })
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          let message = 'photos.unavailable'
          if (error instanceof GoogleDrivePhotoError) {
            if (error.code === 'ambiguousPath') message = 'photos.ambiguous'
            else if (error.code === 'pathNotFound' || error.code === 'notFound')
              message = 'photos.notFound'
            else if (
              error.code === 'authRequired' ||
              error.code === 'permissionDenied'
            )
              message = 'photos.accessError'
            else if (
              error.code === 'invalidContentType' ||
              error.code === 'unsupportedImageType'
            )
              message = 'photos.unsupported'
            else if (error.code === 'networkError') message = 'photos.offline'
          }
          setResult({ path, load, error: message })
        }
      },
    )
    return () => {
      cancelled = true
      photo.release()
    }
  }, [load, connected, attempt, path, visible])

  const current = Boolean(
    result && result.path === path && result.load === load,
  )
  return {
    element,
    source: context?.connected && current ? result?.source : undefined,
    failed: current && !result?.source,
    error: current ? result?.error : undefined,
    context,
    fail: () => {
      if (path && load) {
        context?.invalidate(path)
        setResult({ path, load })
      }
    },
  }
}

export function PhotoAvatar({
  path,
  initials,
}: {
  path: string | undefined
  initials: string
}) {
  const { element, source, fail } = usePhoto(path)
  return (
    <span ref={element} className="person-card__avatar" aria-hidden="true">
      {source ? <img src={source} alt="" onError={fail} /> : initials}
    </span>
  )
}

export function GalleryPhoto({ path, index }: { path: string; index: number }) {
  const { t, i18n } = useTranslation()
  const { element, source, failed, error, context, fail } = usePhoto(path)
  return (
    <span ref={element} className="photos-gallery__item">
      {source ? (
        <img
          src={source}
          alt={t('photos.imageAlt', {
            number: new Intl.NumberFormat(i18n.language).format(index + 1),
          })}
          onError={fail}
        />
      ) : (
        <span>
          {failed || !context?.connected
            ? t(error ?? 'photos.unavailable')
            : '…'}
        </span>
      )}
    </span>
  )
}

export function PhotoGalleryActions() {
  const { t } = useTranslation()
  const context = useContext(PhotoContext)
  return (
    <>
      {context && (
        <div className="form-actions">
          {!context.configured && <p>{t('photos.noFolder')}</p>}
          {context.connected && (
            <button
              className="button button--ghost"
              type="button"
              onClick={context.retry}
            >
              {t('photos.retry')}
            </button>
          )}
          {context.configured && (
            <button
              className="button button--ghost"
              type="button"
              onClick={context.connect}
            >
              {t('photos.reconnect')}
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function PhotoGallery({ paths }: { paths: string[] }) {
  if (paths.length === 0) return null
  return (
    <div className="photos-gallery">
      <div className="photos-gallery__items">
        {paths.map((path, index) => (
          <GalleryPhoto key={`${index}-${path}`} path={path} index={index} />
        ))}
      </div>
      <PhotoGalleryActions />
    </div>
  )
}

function TimelineGalleryPhoto({
  path,
  index,
  singlePortrait,
  placement,
  onDimensions,
}: {
  path: string
  index: number
  singlePortrait: boolean
  placement: { gridColumn?: string; gridRow?: string }
  onDimensions: (index: number, dimensions: PhotoDimensions) => void
}) {
  const { t, i18n } = useTranslation()
  const { element, source, failed, error, context, fail } = usePhoto(path)
  const reportDimensions = (image: HTMLImageElement) => {
    if (image.naturalWidth > 0 && image.naturalHeight > 0) {
      onDimensions(index, {
        width: image.naturalWidth,
        height: image.naturalHeight,
      })
    }
  }
  const alt = t('photos.imageAlt', {
    number: new Intl.NumberFormat(i18n.language).format(index + 1),
  })

  return (
    <span
      ref={element}
      className="photos-gallery__item photos-gallery__item--timeline"
      style={placement}
    >
      {source ? (
        <>
          {singlePortrait && (
            <img
              className="photos-gallery__blurred"
              src={source}
              alt=""
              aria-hidden="true"
              onLoad={(event) => reportDimensions(event.currentTarget)}
            />
          )}
          <img
            className={
              singlePortrait ? 'photos-gallery__foreground' : undefined
            }
            src={source}
            alt={alt}
            onLoad={(event) => reportDimensions(event.currentTarget)}
            onError={fail}
          />
        </>
      ) : (
        <span>
          {failed || !context?.connected
            ? t(error ?? 'photos.unavailable')
            : '…'}
        </span>
      )}
    </span>
  )
}

export function TimelinePhotoCollage({ paths }: { paths: string[] }) {
  const pathsKey = JSON.stringify(paths)
  const [dimensionState, setDimensionState] = useState<{
    pathsKey: string
    values: Array<PhotoDimensions | undefined>
  }>({ pathsKey, values: paths.map(() => undefined) })
  const dimensions =
    dimensionState.pathsKey === pathsKey
      ? dimensionState.values
      : paths.map(() => undefined)
  const layout = useMemo(
    () => getTimelineCollageLayout(paths.map((_, index) => dimensions[index])),
    [dimensions, paths],
  )

  const reportDimensions = (index: number, photoDimensions: PhotoDimensions) =>
    setDimensionState((current) => {
      const currentValues =
        current.pathsKey === pathsKey
          ? current.values
          : paths.map(() => undefined)
      if (
        currentValues[index]?.width === photoDimensions.width &&
        currentValues[index]?.height === photoDimensions.height
      ) {
        return current
      }
      const next = [...currentValues]
      next[index] = photoDimensions
      return { pathsKey, values: next }
    })

  if (paths.length === 0) return null

  return (
    <div className="photos-gallery photos-gallery--timeline">
      <div
        className={`photos-gallery__items photos-gallery__items--timeline photos-gallery__items--${layout.kind}`}
        style={{
          aspectRatio: '2 / 1',
          gridTemplateColumns: layout.columnWeights
            .map((weight) => `${weight}fr`)
            .join(' '),
          gridTemplateRows:
            layout.kind === 'three-landscapes' ||
            layout.kind === 'two-landscapes-one-portrait'
              ? 'repeat(2, minmax(0, 1fr))'
              : 'minmax(0, 1fr)',
        }}
      >
        {paths.map((path, index) => (
          <TimelineGalleryPhoto
            key={`${index}-${path}`}
            path={path}
            index={index}
            singlePortrait={layout.singlePortrait}
            placement={getTimelinePhotoPlacement(index, layout)}
            onDimensions={reportDimensions}
          />
        ))}
      </div>
      <PhotoGalleryActions />
    </div>
  )
}
