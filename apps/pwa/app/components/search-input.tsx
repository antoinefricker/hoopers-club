import { type ComponentProps, useEffect, useRef } from 'react';

import { Input } from './ui/input';

/** The wait before a short search (fewer than 3 characters, or none to clear it) is sent. */
export const SHORT_SEARCH_DELAY = 1000;
/** The wait before a search of 3 characters or more is sent. */
export const SEARCH_DELAY = 500;
const MIN_SEARCH_LENGTH = 3;

/** How long to wait, once the typing stops, before the search is sent. */
export function searchDelay(value: string): number {
  return value.trim().length >= MIN_SEARCH_LENGTH ? SEARCH_DELAY : SHORT_SEARCH_DELAY;
}

type SearchInputProps = Omit<ComponentProps<typeof Input>, 'type' | 'onChange'>;

/**
 * The search field of a list. It sends the form it is in by itself once the typing stops (after
 * 500 ms, or 1 s when there are fewer than 3 characters), so the form needs no search button.
 * Enter still sends it at once. Give it an `aria-label`: it has no visible one.
 */
export function SearchInput({ defaultValue, ...props }: SearchInputProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // What the list already shows, so that typing a character and deleting it sends nothing.
  const sent = useRef(String(defaultValue ?? '').trim());

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Input
      type="search"
      defaultValue={defaultValue}
      {...props}
      onChange={(event) => {
        const field = event.currentTarget;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const value = field.value.trim();
          if (value === sent.current) return;
          sent.current = value;
          field.form?.requestSubmit();
        }, searchDelay(field.value));
      }}
      onKeyDown={(event) => {
        // Enter sends the form by itself: the pending automatic search is then useless.
        if (event.key === 'Enter') {
          clearTimeout(timer.current);
          sent.current = event.currentTarget.value.trim();
        }
        props.onKeyDown?.(event);
      }}
    />
  );
}
