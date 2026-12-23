import { emptyPlayDocument } from '@hoopers-club/core/plays/document';
import {
  fixturePlay,
  P1,
  ROOT,
  STEP_ENTRY,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { BranchId, StepId } from '@hoopers-club/core/plays/engine/index';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { EditorContextProvider } from './editor-context-provider';
import { useEditorContext } from './use-editor-context';

function Probe() {
  const { play, mode, setMode, addPlayer } = useEditorContext();

  return (
    <>
      <output data-testid="count">{play.players.length}</output>
      <output data-testid="mode">{mode}</output>
      <button type="button" onClick={() => addPlayer('defense')}>
        add
      </button>
      <button type="button" onClick={() => setMode('edit')}>
        edit
      </button>
    </>
  );
}

const renderProbe = () =>
  render(
    <EditorContextProvider initialPlay={fixturePlay}>
      <Probe />
    </EditorContextProvider>,
  );

describe('EditorContextProvider', () => {
  it('starts in play mode', () => {
    renderProbe();

    expect(screen.getByTestId('mode')).toHaveTextContent('play');
  });

  it('adds a player through the bound mutation', async () => {
    renderProbe();
    await userEvent.click(screen.getByRole('button', { name: 'add' }));

    expect(screen.getByTestId('count')).toHaveTextContent(String(fixturePlay.players.length + 1));
  });
});

describe('the length of an opened system', () => {
  function Length() {
    const { play } = useEditorContext();
    return <output data-testid="duration">{play.duration}</output>;
  }

  it.each([[undefined], [0]])(
    'is the default one when the stored system is empty and has a length of %s',
    (duration) => {
      render(
        <EditorContextProvider initialPlay={{ ...emptyPlayDocument('fiba'), duration }}>
          <Length />
        </EditorContextProvider>,
      );

      expect(screen.getByTestId('duration')).toHaveTextContent('8');
    },
  );

  it('is kept when the stored system has one', () => {
    render(
      <EditorContextProvider initialPlay={{ ...fixturePlay, duration: 12 }}>
        <Length />
      </EditorContextProvider>,
    );

    expect(screen.getByTestId('duration')).toHaveTextContent('12');
  });
});

describe('the mode of the editor', () => {
  it('opens in the mode it is given, and reports a change', async () => {
    const changes: string[] = [];
    render(
      <EditorContextProvider
        initialPlay={fixturePlay}
        initialMode="edit"
        onModeChange={(mode) => changes.push(mode)}
      >
        <Probe />
      </EditorContextProvider>,
    );

    expect(screen.getByTestId('mode')).toHaveTextContent('edit');
    await userEvent.click(screen.getByRole('button', { name: 'edit' }));
    expect(changes).toEqual(['edit']);
  });
});

describe('forkBranch', () => {
  it('returns null and leaves the play unchanged when the fork is refused', async () => {
    let forked: BranchId | null | undefined;
    function Forker() {
      const { play, forkBranch } = useEditorContext();

      return (
        <>
          <output data-testid="play">{JSON.stringify(play)}</output>
          <button
            type="button"
            onClick={() => (forked = forkBranch(ROOT, 'no-such-step' as StepId, 'Nope'))}
          >
            refuse
          </button>
          <button type="button" onClick={() => (forked = forkBranch(ROOT, STEP_ENTRY, 'Fine'))}>
            accept
          </button>
        </>
      );
    }
    render(
      <EditorContextProvider initialPlay={fixturePlay}>
        <Forker />
      </EditorContextProvider>,
    );
    const before = screen.getByTestId('play').textContent;

    await userEvent.click(screen.getByRole('button', { name: 'refuse' }));

    expect(forked).toBeNull();
    expect(screen.getByTestId('play').textContent).toBe(before);

    // The accepted path writes, so the assertion above is not satisfied by a dead button.
    await userEvent.click(screen.getByRole('button', { name: 'accept' }));

    expect(forked).not.toBeNull();
    expect(screen.getByTestId('play').textContent).not.toBe(before);
  });
});

describe('useEditorContext', () => {
  it('throws outside its provider', () => {
    expect(() => render(<Probe />)).toThrow(/useEditorContext.*EditorContextProvider/s);
  });
});

describe('createPlay', () => {
  function Creator() {
    const { play, selection, select, createPlay, forkBranch } = useEditorContext();

    return (
      <>
        <output data-testid="branches">{play.branches.length}</output>
        <output data-testid="duration">{play.duration}</output>
        <output data-testid="extent">{play.extent}</output>
        <output data-testid="players">{play.players.length}</output>
        <output data-testid="id">{play.id}</output>
        <output data-testid="selected">{selection === null ? 'none' : 'some'}</output>
        <button type="button" onClick={() => select({ kind: 'entity', entityId: P1 })}>
          select
        </button>
        <button type="button" onClick={() => forkBranch(ROOT, STEP_ENTRY, 'Switch')}>
          fork
        </button>
        <button
          type="button"
          onClick={() =>
            createPlay({ name: 'Flex', court: 'fiba', extent: 'half', lineup: 'threeOnThree' })
          }
        >
          create
        </button>
      </>
    );
  }

  const renderCreator = () =>
    render(
      <EditorContextProvider initialPlay={fixturePlay}>
        <Creator />
      </EditorContextProvider>,
    );

  it('replaces the play with a fresh one on its own root branch', async () => {
    renderCreator();
    await userEvent.click(screen.getByRole('button', { name: 'create' }));

    expect(screen.getByTestId('id')).not.toHaveTextContent(fixturePlay.id);
    expect(screen.getByTestId('branches')).toHaveTextContent('1');
    expect(screen.getByTestId('players')).toHaveTextContent('6');
    expect(screen.getByTestId('extent')).toHaveTextContent('half');
  });

  it('gives a new system eight seconds of timeline', async () => {
    renderCreator();
    await userEvent.click(screen.getByRole('button', { name: 'create' }));

    expect(screen.getByTestId('duration')).toHaveTextContent('8');
  });

  it('clears the selection', async () => {
    renderCreator();
    await userEvent.click(screen.getByRole('button', { name: 'select' }));
    expect(screen.getByTestId('selected')).toHaveTextContent('some');

    await userEvent.click(screen.getByRole('button', { name: 'create' }));

    expect(screen.getByTestId('selected')).toHaveTextContent('none');
  });

  it('leaves no trace of the variants the old system carried', async () => {
    renderCreator();
    await userEvent.click(screen.getByRole('button', { name: 'fork' }));
    expect(screen.getByTestId('branches')).toHaveTextContent('3');

    await userEvent.click(screen.getByRole('button', { name: 'create' }));

    expect(screen.getByTestId('branches')).toHaveTextContent('1');
  });
});

describe('clearPlay', () => {
  it('empties the system without replacing it, and lets go of the selection', async () => {
    function Clearer() {
      const { play, selection, select, clearPlay } = useEditorContext();

      return (
        <>
          <output data-testid="id">{play.id}</output>
          <output data-testid="name">{play.name}</output>
          <output data-testid="count">{play.players.length}</output>
          <output data-testid="branches">{play.branches.length}</output>
          <output data-testid="selection">{selection === null ? 'none' : selection.kind}</output>
          <button type="button" onClick={() => select({ kind: 'entity', entityId: P1 })}>
            select
          </button>
          <button type="button" onClick={clearPlay}>
            clear
          </button>
        </>
      );
    }

    render(
      <EditorContextProvider initialPlay={fixturePlay}>
        <Clearer />
      </EditorContextProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'select' }));
    expect(screen.getByTestId('selection')).toHaveTextContent('entity');

    await userEvent.click(screen.getByRole('button', { name: 'clear' }));

    // The system is the same system: a save after a clear still overwrites the row it came from.
    expect(screen.getByTestId('id')).toHaveTextContent(fixturePlay.id);
    expect(screen.getByTestId('name')).toHaveTextContent(fixturePlay.name);
    expect(screen.getByTestId('count')).toHaveTextContent('0');
    expect(screen.getByTestId('branches')).toHaveTextContent('1');
    // The selected player is gone, so a selection naming it would outlive what it points at.
    expect(screen.getByTestId('selection')).toHaveTextContent('none');
  });
});
