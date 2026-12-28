import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Sidebar, SidebarContent, SidebarProvider, SidebarTrigger } from './sidebar';

function renderSidebar({ defaultOpen = false }: { defaultOpen?: boolean } = {}) {
  const user = userEvent.setup({ delay: null });
  render(
    <SidebarProvider defaultOpen={defaultOpen}>
      <button type="button">Avant</button>
      <Sidebar collapsible="icon">
        <SidebarContent>
          <a href="/admin">Tableau de bord</a>
        </SidebarContent>
      </Sidebar>
      <SidebarTrigger aria-label="Basculer" />
      <button type="button">Après</button>
    </SidebarProvider>,
  );
  const sidebar = () => document.querySelector<HTMLElement>('[data-slot="sidebar"]')!;
  const container = () => document.querySelector<HTMLElement>('[data-slot="sidebar-container"]')!;
  // The peek clears `data-collapsible` so that the expanded styles apply.
  const isPeeking = () => sidebar().dataset.peek === 'true';
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  return { user, sidebar, container, isPeeking, wait };
}

describe('Sidebar peek', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is collapsed with no peek at first', () => {
    const { sidebar, isPeeking } = renderSidebar();

    expect(sidebar().dataset.state).toBe('collapsed');
    expect(sidebar().dataset.collapsible).toBe('icon');
    expect(isPeeking()).toBe(false);
  });

  it('opens when the pointer rests on the rail for 150ms, not before', async () => {
    const { container, sidebar, isPeeking, wait } = renderSidebar();

    fireEvent.pointerEnter(container());
    wait(149);
    expect(isPeeking()).toBe(false);

    wait(1);
    expect(isPeeking()).toBe(true);
    // The state stays collapsed (it is what the cookie stores) but the expanded styles apply.
    expect(sidebar().dataset.state).toBe('collapsed');
    expect(sidebar().dataset.collapsible).toBe('');
  });

  it('does not open when the pointer only crosses the rail', async () => {
    const { user, container, isPeeking, wait } = renderSidebar();

    await user.hover(container());
    wait(100);
    await user.unhover(container());
    wait(500);

    expect(isPeeking()).toBe(false);
  });

  it('closes 250ms after the pointer leaves, not before', async () => {
    const { container, isPeeking, wait } = renderSidebar();
    fireEvent.pointerEnter(container());
    wait(150);

    fireEvent.pointerLeave(container());
    wait(249);
    expect(isPeeking()).toBe(true);

    wait(1);
    expect(isPeeking()).toBe(false);
  });

  it('stays open when the pointer comes back before it closes', async () => {
    const { user, container, isPeeking, wait } = renderSidebar();
    await user.hover(container());
    wait(150);

    await user.unhover(container());
    wait(100);
    await user.hover(container());
    wait(1000);

    expect(isPeeking()).toBe(true);
  });

  it('opens at once when the focus enters, and closes when it leaves for the page', async () => {
    const { user, isPeeking } = renderSidebar();

    await user.tab(); // « Avant »
    expect(isPeeking()).toBe(false);

    await user.tab(); // the link in the sidebar
    expect(screen.getByRole('link', { name: 'Tableau de bord' })).toHaveFocus();
    expect(isPeeking()).toBe(true);

    await user.tab(); // out of the sidebar
    expect(isPeeking()).toBe(false);
  });

  it('closes on Escape', async () => {
    const { user, isPeeking } = renderSidebar();
    await user.tab();
    await user.tab();
    expect(isPeeking()).toBe(true);

    await user.keyboard('{Escape}');

    expect(isPeeking()).toBe(false);
  });

  it('ignores a touch pointer', () => {
    const { container, isPeeking, wait } = renderSidebar();

    fireEvent.pointerOver(container(), { pointerType: 'touch' });
    fireEvent.pointerEnter(container(), { pointerType: 'touch' });
    wait(1000);

    expect(isPeeking()).toBe(false);
  });

  it('never peeks while expanded', async () => {
    const { user, container, sidebar, isPeeking, wait } = renderSidebar({ defaultOpen: true });

    await user.hover(container());
    wait(1000);

    expect(sidebar().dataset.state).toBe('expanded');
    expect(isPeeking()).toBe(false);
  });

  it('leaves no stuck peek when it is toggled while peeking', async () => {
    const { user, container, sidebar, isPeeking, wait } = renderSidebar();
    await user.hover(container());
    wait(150);
    expect(isPeeking()).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Basculer' }));
    expect(sidebar().dataset.state).toBe('expanded');
    expect(isPeeking()).toBe(false);

    await user.unhover(container());
    wait(1000);
    await user.click(screen.getByRole('button', { name: 'Basculer' }));
    expect(sidebar().dataset.state).toBe('collapsed');
    expect(sidebar().dataset.collapsible).toBe('icon');
    expect(isPeeking()).toBe(false);
  });
});
