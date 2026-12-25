export default function WelcomeTree() {
  return (
    <svg
      className="welcome-tree"
      viewBox="0 0 320 400"
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2.5"
      >
        <path
          className="welcome-tree__trunk"
          pathLength="1"
          d="M160 400V118"
        />
        <path
          className="welcome-tree__branch welcome-tree__branch--left"
          pathLength="1"
          d="M160 336 88 266"
        />
        <path
          className="welcome-tree__branch welcome-tree__branch--right"
          pathLength="1"
          d="M160 306 237 225"
        />
        <path
          className="welcome-tree__branch welcome-tree__branch--top"
          pathLength="1"
          d="M160 258V88"
        />
        <path
          className="welcome-tree__branch welcome-tree__branch--low-left"
          pathLength="1"
          d="m160 366-54-28-43 4"
        />
        <path
          className="welcome-tree__branch welcome-tree__branch--low-right"
          pathLength="1"
          d="m160 348 59-34 46 7"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--left"
          pathLength="1"
          d="m88 266-34-37-35-5"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--left-mid"
          pathLength="1"
          d="m88 266-3-54-27-32"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--right"
          pathLength="1"
          d="m237 225 36-36 35-4"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--right-mid"
          pathLength="1"
          d="m237 225 4-57 28-31"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--top-left"
          pathLength="1"
          d="m160 176-38-37-32-3"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--top-right"
          pathLength="1"
          d="m160 145 38-41 34-4"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--outer-left"
          pathLength="1"
          d="m63 342-20-26-26-3"
        />
        <path
          className="welcome-tree__twig welcome-tree__twig--outer-right"
          pathLength="1"
          d="m265 321 22-27 26 1"
        />
        <path d="M119 400h82" />
      </g>
      <g
        className="welcome-tree__buds"
        fill="var(--cream)"
        stroke="currentColor"
        strokeWidth="2.5"
      >
        <circle
          className="welcome-tree__bud welcome-tree__bud--top"
          cx="160"
          cy="84"
          r="8"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--left"
          cx="16"
          cy="222"
          r="7"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--right"
          cx="304"
          cy="185"
          r="7"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--outer-left"
          cx="16"
          cy="310"
          r="6"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--outer-right"
          cx="314"
          cy="295"
          r="6"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--left-high"
          cx="88"
          cy="226"
          r="7"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--left-upper"
          cx="58"
          cy="176"
          r="6"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--right-high"
          cx="241"
          cy="164"
          r="7"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--right-upper"
          cx="269"
          cy="131"
          r="6"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--crown-left"
          cx="90"
          cy="136"
          r="6"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--crown-right"
          cx="232"
          cy="99"
          r="6"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--low-left"
          cx="63"
          cy="342"
          r="6"
        />
        <circle
          className="welcome-tree__bud welcome-tree__bud--low-right"
          cx="265"
          cy="321"
          r="6"
        />
      </g>
    </svg>
  )
}
