import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import type { LucideIcon } from 'lucide-react';
import { Toggle as TogglePrimitive } from 'radix-ui';
import type * as React from 'react';

import { StruckIcon } from './struck-icon';

const toggleVariants = cva(
  "group/toggle inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-transparent hover:bg-muted hover:text-foreground',
        outline:
          'border-border bg-background hover:bg-muted hover:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
      },
      size: {
        default: 'h-8 gap-1.5 px-2.5',
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-9 gap-1.5 px-2.5',
        icon: 'size-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/**
 * A button that stays pressed. On and off look the same: the icon says which it is, struck
 * through when off, so the icon is required and the state is controlled (the icon follows it).
 * `aria-pressed` is set for us; give the button an `aria-label` when it has no text.
 */
function Toggle({
  className,
  variant = 'default',
  size = 'default',
  icon,
  pressed,
  onPressedChange,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof TogglePrimitive.Root>,
  'pressed' | 'defaultPressed' | 'onPressedChange'
> &
  VariantProps<typeof toggleVariants> & {
    icon: LucideIcon;
    pressed: boolean;
    onPressedChange: (pressed: boolean) => void;
  }) {
  return (
    <TogglePrimitive.Root
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      pressed={pressed}
      onPressedChange={onPressedChange}
      {...props}
    >
      <StruckIcon icon={icon} struck={!pressed} />
      {children}
    </TogglePrimitive.Root>
  );
}

export { Toggle, toggleVariants };
