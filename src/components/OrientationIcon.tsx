import { type LayoutOrientation } from '../layout/computeLayout'

export default function OrientationIcon({
  orientation,
}: {
  orientation: LayoutOrientation
}) {
  if (orientation === 'vertical') {
    return (
      <svg
        className="orientation-icon"
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="9" y="2" width="6" height="5" rx="1" />
        <rect x="3" y="17" width="6" height="5" rx="1" />
        <rect x="15" y="17" width="6" height="5" rx="1" />
        <path d="M12 7v5M6 17v-5h12v5" />
      </svg>
    )
  }

  return (
      <svg
          className="orientation-icon"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
      >
        <rect x="2" y="9" width="5" height="6" rx="1" />
        <rect x="17" y="3" width="5" height="6" rx="1" />
        <rect x="17" y="15" width="5" height="6" rx="1" />
        <path d="M7 12h6M17 6h-4v12h4" />
      </svg>
  )
}
