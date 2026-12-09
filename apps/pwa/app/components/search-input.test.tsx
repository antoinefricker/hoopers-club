import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SEARCH_DELAY, searchDelay, SearchInput, SHORT_SEARCH_DELAY } from './search-input';

describe('searchDelay', () => {
  it('waits 500 ms for 3 characters or more, and 1 s for fewer', () => {
    expect(searchDelay('abc')).toBe(SEARCH_DELAY);
    expect(searchDelay('camille')).toBe(500);
    expect(searchDelay('ab')).toBe(SHORT_SEARCH_DELAY);
    expect(searchDelay('')).toBe(1000);
  });

  it('counts the characters without the spaces around', () => {
    expect(searchDelay('  a ')).toBe(SHORT_SEARCH_DELAY);
    expect(searchDelay(' abc ')).toBe(SEARCH_DELAY);
  });
});

describe('SearchInput', () => {
  const submitted: string[] = [];

  function renderField(defaultValue = '') {
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submitted.push(String(new FormData(event.currentTarget).get('q')));
        }}
      >
        <SearchInput name="q" aria-label="Rechercher" defaultValue={defaultValue} />
      </form>,
    );
    const field = screen.getByLabelText('Rechercher');
    return { field, type: (value: string) => fireEvent.change(field, { target: { value } }) };
  }

  beforeEach(() => {
    submitted.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('sends the form 500 ms after the typing stops, for 3 characters or more', () => {
    const { type } = renderField();

    type('cam');
    vi.advanceTimersByTime(499);
    expect(submitted).toEqual([]);
    vi.advanceTimersByTime(1);

    expect(submitted).toEqual(['cam']);
  });

  it('waits 1 s for fewer than 3 characters', () => {
    const { type } = renderField();

    type('ca');
    vi.advanceTimersByTime(999);
    expect(submitted).toEqual([]);
    vi.advanceTimersByTime(1);

    expect(submitted).toEqual(['ca']);
  });

  it('waits for the typing to stop, and sends once', () => {
    const { type } = renderField();

    type('cam');
    vi.advanceTimersByTime(400);
    type('camille');
    vi.advanceTimersByTime(400);
    expect(submitted).toEqual([]);
    vi.advanceTimersByTime(100);

    expect(submitted).toEqual(['camille']);
  });

  it('sends an emptied field, after 1 s, to clear the search', () => {
    const { type } = renderField('camille');

    type('');
    vi.advanceTimersByTime(999);
    expect(submitted).toEqual([]);
    vi.advanceTimersByTime(1);

    expect(submitted).toEqual(['']);
  });

  it('sends nothing when the field comes back to what the list shows', () => {
    const { type } = renderField('camille');

    type('camillex');
    type('camille');
    vi.advanceTimersByTime(2000);

    expect(submitted).toEqual([]);
  });

  it('drops the pending search on Enter, which sends the form by itself', () => {
    const { field, type } = renderField();

    type('camille');
    fireEvent.keyDown(field, { key: 'Enter' });
    vi.advanceTimersByTime(2000);

    expect(submitted).toEqual([]);
  });
});
