import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react';
import { useState } from 'react';

export interface BarActionButtonProps extends Omit<
  ComponentPropsWithRef<'button'>,
  'color' | 'children'
> {
  /** Names the button for a screen reader; there is no text to do it. */
  label: string;
  icon: ReactNode;
  /** Any CSS colour. Left out, the button has no fill. */
  background?: string;
  /** Any CSS colour, for the pointer being over the button. Left out, the fill stays. */
  hoverBackground?: string;
  /** Any CSS colour. Left out, the app's own colour. */
  iconColor?: string;
  /** How wide the button is, as CSS: a grid cell on the timeline. Left out, as wide as it is tall. */
  width?: string;
  testId?: string;
}

/**
 * A small control drawn inside a bar, at its end: remove, edit. Its colours are the caller's, so
 * it wears the bar's own whichever bar it sits in.
 */
export function BarActionButton({
  label,
  icon,
  background = 'transparent',
  hoverBackground,
  iconColor = 'var(--primary)',
  width,
  testId,
  ref: forwardedRef,
  style,
  ...rest
}: BarActionButtonProps): ReactElement {
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      ref={forwardedRef}
      data-testid={testId}
      aria-label={label}
      {...rest}
      onMouseEnter={(event) => {
        setHovered(true);
        rest.onMouseEnter?.(event);
      }}
      onMouseLeave={(event) => {
        setHovered(false);
        rest.onMouseLeave?.(event);
      }}
      className="inline-flex size-[18px] shrink-0 items-center justify-center p-0"
      style={{
        background: hovered && hoverBackground !== undefined ? hoverBackground : background,
        color: iconColor,
        // Both: the button's own stylesheet floors its width at its height.
        ...(width === undefined ? {} : { width, minWidth: width }),
        ...style,
      }}
    >
      {icon}
    </button>
  );
}
