import type { LucideIcon } from 'lucide-react';

// The band of the icon the strike replaces: a diagonal gap on each side of the line, so the
// strike reads on any background without painting a color over it.
const GAP =
  'linear-gradient(to top right, #000 calc(50% - 1.75px), transparent calc(50% - 1.75px), transparent calc(50% + 1.75px), #000 calc(50% + 1.75px))';

/**
 * An icon with an oblique strike through it, from the top left to the bottom right, for a thing
 * that is off or hidden. The icon is cut along the line, so the strike keeps the icon's color and
 * works on a white, a tinted or a filled button alike. Decorative: the button names the state.
 */
export function StruckIcon({ icon: Icon, struck }: { icon: LucideIcon; struck: boolean }) {
  return (
    <span className="relative inline-flex size-4 shrink-0" aria-hidden="true">
      <Icon style={struck ? { maskImage: GAP, WebkitMaskImage: GAP } : undefined} />
      {struck && (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          className="absolute inset-0 size-full"
          data-testid="strike"
        >
          <path d="M3 3 21 21" />
        </svg>
      )}
    </span>
  );
}
