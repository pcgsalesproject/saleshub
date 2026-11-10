// `onLight` swaps the white strokes/text for navy so it reads on white backgrounds (login card).
// `iconOnly` crops to the hexagon for the collapsed sidebar.
export default function SalesHubLogo({ iconOnly = false, onLight = false, className }: { iconOnly?: boolean; onLight?: boolean; className?: string }) {
  const main = onLight ? "#102E5A" : "#FFFFFF";
  return (
    <svg
      viewBox={iconOnly ? "0 0 58 58" : "0 0 230 58"}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="SalesHub"
    >
      {/* Hexagon */}
      <g
        fill="none"
        stroke={main}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M29 4 L52 17 L52 43 L29 56 L6 43 L6 17 Z" />
        <path d="M29 4 V23" />
        <path d="M6 43 L21 34" />
        <path d="M52 43 L37 34" />
      </g>

      {/* Center Hub */}
      <path d="M29 20 L40 26 L40 39 L29 45 L18 39 L18 26 Z" fill="#0878D1" />

      {/* Wordmark */}
      {!iconOnly && (
        <text
          x="67"
          y="39"
          fontFamily="Arial, Helvetica, sans-serif"
          fontSize="31"
          fontWeight="700"
          letterSpacing="-1"
        >
          <tspan fill={main}>Sales</tspan>
          <tspan fill="#0878D1">Hub</tspan>
        </text>
      )}
    </svg>
  );
}
