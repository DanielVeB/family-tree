import { useTranslation } from 'react-i18next'

export default function ViewModeSwitch({
  viewMode,
  onChange,
}: {
  viewMode: 'focused' | 'canvas'
  onChange: (mode: 'focused' | 'canvas') => void
}) {
  const { t } = useTranslation()
  return (
    <div
      className="view-mode-switch"
      role="group"
      aria-label={t('focused.viewLabel')}
    >
      <button
        type="button"
        aria-label={t('focused.viewPeople')}
        aria-pressed={viewMode === 'focused'}
        onClick={() => onChange('focused')}
      >
        <svg
          className="view-mode-switch__icon"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="7" r="3" />
          <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
        </svg>
        <span className="view-mode-switch__label">
          {t('focused.viewPeople')}
        </span>
      </button>
      <button
        type="button"
        aria-label={t('focused.viewCanvas')}
        aria-pressed={viewMode === 'canvas'}
        onClick={() => onChange('canvas')}
      >
        <svg
          className="view-mode-switch__icon"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="9" y="2" width="6" height="5" rx="1" />
          <rect x="2" y="17" width="6" height="5" rx="1" />
          <rect x="16" y="17" width="6" height="5" rx="1" />
          <path d="M12 7v5M5 17v-5h14v5" />
        </svg>
        <span className="view-mode-switch__label">
          {t('focused.viewCanvas')}
        </span>
      </button>
    </div>
  )
}
