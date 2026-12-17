import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import { ChevronDown } from 'lucide-react';
import type * as React from 'react';

const calloutVariants = cva('w-full rounded-lg border px-3 py-2.5 text-left text-sm', {
  variants: {
    variant: {
      default: 'border-border bg-card text-card-foreground',
      error: 'border-destructive/40 bg-destructive/10 text-destructive',
      warning: 'border-warning/50 bg-warning/10 text-warning-text',
      success: 'border-success/50 bg-success/10 text-success-text',
      info: 'border-border bg-muted/40',
    },
  },
  defaultVariants: { variant: 'default' },
});

type CalloutProps = Omit<React.ComponentProps<'div'>, 'title'> &
  VariantProps<typeof calloutVariants> & {
    /** Giving a title makes the box collapsible: the title is the toggle. */
    title?: React.ReactNode;
    /** Optional icon shown before the title. */
    icon?: React.ReactNode;
    /** Initial state of a collapsible box. Open by default. */
    defaultOpen?: boolean;
  };

/**
 * A colored box for content (not a message: it has no `role="alert"`).
 * Without a title it is a plain box; with one it collapses through a native `<details>`.
 */
function Callout({
  variant = 'default',
  title,
  icon,
  defaultOpen = true,
  className,
  children,
  ...props
}: CalloutProps) {
  const classes = cn(calloutVariants({ variant }), className);

  if (title == null) {
    return (
      <div
        data-slot="callout"
        data-variant={variant}
        // A heading written inside a plain box shares the size of a callout title.
        className={cn(classes, '[&_h2]:text-lg [&_h2]:font-medium')}
        {...props}
      >
        {icon && <div className="mb-1 [&_svg]:size-4">{icon}</div>}
        {children}
      </div>
    );
  }

  return (
    <div data-slot="callout" data-variant={variant} className={classes} {...props}>
      <details open={defaultOpen} className="group/callout">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-lg font-medium select-none marker:hidden [&::-webkit-details-marker]:hidden">
          {icon && <span className="shrink-0 [&_svg]:size-4">{icon}</span>}
          <span className="flex-1">{title}</span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 transition-transform group-open/callout:rotate-180"
          />
        </summary>
        <div className="mt-2">{children}</div>
      </details>
    </div>
  );
}

export { Callout, calloutVariants };
