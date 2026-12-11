import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { Pagination } from './pagination';

describe('Pagination', () => {
  it('links to the pages with the address given', () => {
    render(
      <MemoryRouter>
        <Pagination
          page={1}
          pageSize={10}
          total={25}
          itemsLabel="Images"
          hrefFor={(target) => `?page=${target}`}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Images 1 à 10 sur 25')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Page 2' })).toHaveAttribute('href', '/?page=2');
    expect(screen.getByRole('link', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
  });

  it('calls onPageChange with buttons where the page is not in the address', async () => {
    const onPageChange = vi.fn();
    render(
      <Pagination
        page={2}
        pageSize={10}
        total={25}
        itemsLabel="Images"
        onPageChange={onPageChange}
      />,
    );

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(screen.getByRole('button', { name: 'Page 3' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });
});
