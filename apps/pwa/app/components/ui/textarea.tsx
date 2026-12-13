import { cn } from 'cn';
import * as React from 'react';

const number = new Intl.NumberFormat('fr-FR');

type TextareaProps = React.ComponentProps<'textarea'> & {
  /** Show how many characters are typed, under the field. */
  showCount?: boolean;
  /**
   * The length to aim for: the count then reads "12/180 caractères". Without it, the count only
   * shows the number typed ("12 caractères"). A `maxLength` is a limit, not a recommendation, so it
   * is not shown.
   */
  recommendedLength?: number;
};

/**
 * A multi-line text field, styled like `Input`. It shows 3 lines unless `rows` says otherwise, and
 * a counter of characters when `showCount` is set.
 */
function Textarea({
  className,
  rows = 3,
  showCount = false,
  recommendedLength,
  onChange,
  id,
  'aria-describedby': describedBy,
  ...props
}: TextareaProps) {
  const generatedId = React.useId();
  const countId = `${id ?? generatedId}-count`;
  // A controlled field gives its value; an uncontrolled one is followed as it is typed.
  const [typed, setTyped] = React.useState(String(props.defaultValue ?? '').length);
  const count = props.value !== undefined ? String(props.value).length : typed;

  return (
    <>
      <textarea
        id={id}
        data-slot="textarea"
        rows={rows}
        aria-describedby={
          showCount ? [describedBy, countId].filter(Boolean).join(' ') : describedBy
        }
        onChange={(event) => {
          setTyped(event.target.value.length);
          onChange?.(event);
        }}
        className={cn(
          'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40',
          className,
        )}
        {...props}
      />
      {showCount && (
        <p
          id={countId}
          data-slot="textarea-count"
          className="-mt-[5px] px-[10px] text-right text-xs text-muted-foreground"
        >
          {recommendedLength === undefined
            ? `${number.format(count)} caractères`
            : `${number.format(count)}/${number.format(recommendedLength)} caractères`}
        </p>
      )}
    </>
  );
}

export { Textarea };
