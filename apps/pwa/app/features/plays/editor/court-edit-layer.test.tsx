import {
  fixturePlay,
  P1,
  P2,
  ROOT,
  SWITCH,
} from '@hoopers-club/core/plays/engine/__fixtures__/play';
import type { BallId, Keyframe, Play, PlayerId } from '@hoopers-club/core/plays/engine/index';
import { holderAt, resolveBranch, validatePlay } from '@hoopers-club/core/plays/engine/index';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Fragment, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CourtEditLayer } from './court-edit-layer';
import { PlayEditor } from './play-editor';
import {
  dragToken,
  enterEditMode,
  LivePlayback,
  readProbe,
  renderEditor,
  SeekTo,
  SelectBranch,
  trackOf,
} from './test-utils/render-editor';
import { B2, B3, threeBalls, withBalls } from './test-utils/several-balls';
import { stubViewportWidth } from './test-utils/viewport';
import { useEditorContext } from './use-editor-context';

// The layer is an SVG fragment, so give it the svg it will have in PlayCanvas.
const layer = (
  <svg>
    <CourtEditLayer />
  </svg>
);

describe('CourtEditLayer', () => {
  it('replaces the keyframe at the playhead', async () => {
    renderEditor(fixturePlay, layer);
    const before = trackOf(readProbe().play, ROOT, P1).length;

    await dragToken(P1);

    // The fixture's P1 has keyframes at t = 0, 2, 4. The drag lands at the playhead (t = 0),
    // replacing that one, so a single commit leaves the count unchanged; three commits at one
    // time would too. The seek test below pins "adds one" at a fresh time.
    expect(trackOf(readProbe().play, ROOT, P1)).toHaveLength(before);
  });

  it('gains one keyframe at a fresh time', async () => {
    renderEditor(
      fixturePlay,
      <>
        {layer}
        <SeekTo t={1} />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'seek 1' }));
    const before = trackOf(readProbe().play, ROOT, P1).length;

    await dragToken(P1);

    // A fresh time gains exactly one keyframe. This cannot tell one commit from three at the
    // same time (they overwrite each other), so the per-move guard is the next test, which
    // requires the play to be byte-identical while the pointer is down.
    const after = trackOf(readProbe().play, ROOT, P1);
    expect(after.length).toBe(before + 1);
    expect(after.some((k) => k.t === 1)).toBe(true);
  });

  it('writes the keyframe at the current playhead time', async () => {
    renderEditor(fixturePlay, layer);

    await dragToken(P1);

    const times = trackOf(readProbe().play, ROOT, P1).map((k) => k.t);
    expect(times.filter((t) => t === 0)).toHaveLength(1);
  });

  it('moves the keyframe to the released point', async () => {
    renderEditor(fixturePlay, layer);

    await dragToken(P1);

    // No layout in jsdom, so the release point is the court centre.
    expect(trackOf(readProbe().play, ROOT, P1)[0]).toMatchObject({
      t: 0,
      position: { x: 14, y: 7.5 },
    });
  });

  it('leaves the play untouched while the pointer is still down', async () => {
    renderEditor(fixturePlay, layer);
    const user = userEvent.setup();
    const token = screen.getByTestId(`edit-token-${P1}`);
    const before = JSON.stringify(readProbe().play);

    await user.pointer([
      { keys: '[MouseLeft>]', target: token },
      { target: token, coords: { clientX: 90, clientY: 90 } },
    ]);

    expect(JSON.stringify(readProbe().play)).toBe(before);
  });

  it('does not start a drag before the fork on a child branch', async () => {
    renderEditor(
      fixturePlay,
      <>
        {layer}
        <SelectBranch branchId={SWITCH} />
      </>,
    );
    // Select the child branch first. 'Defence switches' forks at 'Entry pass' (t = 2) and the
    // clock is still at 0, so the playhead is before the fork.
    await userEvent.click(screen.getByRole('button', { name: `select ${SWITCH}` }));
    const before = JSON.stringify(readProbe().play);

    await dragToken(P1);

    expect(JSON.stringify(readProbe().play)).toBe(before);
  });

  describe('the fork guard in the UI', () => {
    // jsdom has no pointer capture; stub it so the gesture's first side effect is observable.
    const setPointerCapture = vi.fn();
    const original = SVGElement.prototype.setPointerCapture;
    afterEach(() => {
      SVGElement.prototype.setPointerCapture = original;
      setPointerCapture.mockClear();
    });

    const renderOnChild = async (seekTo?: number) => {
      SVGElement.prototype.setPointerCapture = setPointerCapture;
      renderEditor(
        fixturePlay,
        <>
          {layer}
          <SelectBranch branchId={SWITCH} />
          <SeekTo t={seekTo ?? 0} />
        </>,
      );
      await userEvent.click(screen.getByRole('button', { name: `select ${SWITCH}` }));
      if (seekTo !== undefined)
        await userEvent.click(screen.getByRole('button', { name: `seek ${seekTo}` }));
    };

    const pressAndMove = async () => {
      const token = screen.getByTestId(`edit-token-${P1}`);
      await userEvent.setup().pointer([
        { keys: '[MouseLeft>]', target: token },
        { target: token, coords: { clientX: 80, clientY: 60 } },
      ]);
    };

    it('takes no pointer capture and shows no ghost before the fork', async () => {
      await renderOnChild();

      await pressAndMove();

      expect(setPointerCapture).not.toHaveBeenCalled();
      expect(screen.getByTestId('edit-ghost')).toHaveAttribute('visibility', 'hidden');
    });

    it('takes pointer capture and shows the ghost mid-gesture after the fork', async () => {
      await renderOnChild(3);

      await pressAndMove();

      expect(setPointerCapture).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('edit-ghost')).toHaveAttribute('visibility', 'visible');
    });
  });

  it('writes on the child branch once the playhead is past the fork', async () => {
    renderEditor(
      fixturePlay,
      <>
        {layer}
        <SelectBranch branchId={SWITCH} />
        <SeekTo t={3} />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: `select ${SWITCH}` }));
    await userEvent.click(screen.getByRole('button', { name: 'seek 3' }));

    await dragToken(P1);

    // P1 has a single keyframe at t = 3 on this branch; the drag replaces it.
    expect(trackOf(readProbe().play, SWITCH, P1)).toEqual([{ t: 3, position: { x: 14, y: 7.5 } }]);
    expect(trackOf(readProbe().play, ROOT, P1)).toHaveLength(3);
  });

  describe('the ball', () => {
    // The release point is the court centre in jsdom, so put P2 there to be a drop target.
    const centred: Play = {
      ...fixturePlay,
      branches: fixturePlay.branches.map((b) =>
        b.id === ROOT
          ? { ...b, tracks: { ...b.tracks, [P2]: [{ t: 0, position: { x: 14, y: 7.5 } }] } }
          : b,
      ),
    };

    it('attaches to a player when dropped within the snap radius', async () => {
      renderEditor(centred, layer);

      await dragToken('ball');

      expect(trackOf(readProbe().play, ROOT, 'ball')[0]).toEqual({ t: 0, attachedTo: P2 });
    });

    it('is released to a free position when dropped on open court', async () => {
      renderEditor(fixturePlay, layer);

      await dragToken('ball');

      // Nobody is at the court centre in the fixture, so there is nothing to attach to.
      expect(trackOf(readProbe().play, ROOT, 'ball')[0]).toEqual({
        t: 0,
        position: { x: 14, y: 7.5 },
      });
    });
  });

  describe('several balls', () => {
    const REFUSED = 'Ce joueur tient déjà un ballon.';
    const CENTRE = { x: 14, y: 7.5 };

    // The layer reports a refused drop; the editor shows it over the court. This stands in for it.
    // (The probe is an `output`, a status too, so the hint is found by its words.)
    function HintedLayer() {
      const [hint, setHint] = useState<string | null>(null);

      return (
        <>
          <svg>
            <CourtEditLayer onHint={setHint} />
          </svg>
          {hint !== null && <p role="status">{hint}</p>}
        </>
      );
    }

    // P2 stands at the court centre, where a drop lands in jsdom, for the whole play.
    const centreP2 = (play: Play): Play => ({
      ...play,
      branches: play.branches.map((b) =>
        b.id === ROOT ? { ...b, tracks: { ...b.tracks, [P2]: [{ t: 0, position: CENTRE }] } } : b,
      ),
    });
    const twoBalls = (ball: Keyframe[], second: Keyframe[]) =>
      centreP2(withBalls({ ball, [B2]: second }));

    it('gives each ball its own hit target, named by its number', () => {
      renderEditor(threeBalls, layer);

      expect(screen.getByTestId('edit-token-ball')).toHaveAttribute(
        'aria-label',
        'Déplacer le ballon',
      );
      expect(screen.getByTestId(`edit-token-${B2}`)).toHaveAttribute(
        'aria-label',
        'Déplacer le ballon 2',
      );
      expect(screen.getByTestId(`edit-token-${B3}`)).toHaveAttribute(
        'aria-label',
        'Déplacer le ballon 3',
      );
    });

    it('writes a drag of the second ball into its own track only', async () => {
      renderEditor(threeBalls, layer);
      const before = readProbe().play;

      await dragToken(B2);

      const after = readProbe().play;
      expect(trackOf(after, ROOT, B2)[0]).toEqual({ t: 0, position: CENTRE });
      expect(trackOf(after, ROOT, 'ball')).toEqual(trackOf(before, ROOT, 'ball'));
      expect(trackOf(after, ROOT, B3)).toEqual(trackOf(before, ROOT, B3));
    });

    it('shows the copy of the ball being dragged, and of no other ball', async () => {
      renderEditor(threeBalls, layer);
      const token = screen.getByTestId(`edit-token-${B2}`);

      await userEvent.setup().pointer([
        { keys: '[MouseLeft>]', target: token },
        { target: token, coords: { clientX: 80, clientY: 60 } },
      ]);

      const ghost = (id: string) => document.querySelector(`[data-ghost-of="${id}"]`);
      expect(ghost(B2)).toHaveAttribute('display', 'inline');
      expect(ghost('ball')).toHaveAttribute('display', 'none');
      expect(ghost(B2)?.querySelector('[data-testid="ball-number"]')).toHaveTextContent('2');
    });

    it('refuses a drop on a player who already holds another ball, and says why', async () => {
      // P2 holds B3 from 0 to 1.
      renderEditor(centreP2(threeBalls), <HintedLayer />);
      const before = trackOf(readProbe().play, ROOT, B2);

      await dragToken(B2);

      expect(trackOf(readProbe().play, ROOT, B2)).toEqual(before);
      expect(screen.getByText(REFUSED)).toHaveAttribute('role', 'status');
    });

    it('refuses a drop whose hold would run into the other ball later on', async () => {
      // P2 holds nothing at 1: the first ball is in the air until they catch it at 3. B2 next
      // goes to P1 at 4, so a drop on P2 at 1 makes them hold it until 3.5, over the catch.
      const play = twoBalls(
        [
          { t: 0, position: { x: 5, y: 5 } },
          { t: 3, attachedTo: P2 },
          { t: 6, attachedTo: P2 },
        ],
        [
          { t: 0, position: { x: 20, y: 3 } },
          { t: 4, attachedTo: P1 },
        ],
      );
      expect(holderAt(resolveBranch(play, ROOT), 'ball', 1)).toBeNull();
      renderEditor(
        play,
        <>
          <HintedLayer />
          <SeekTo t={1} />
        </>,
      );
      await userEvent.click(screen.getByRole('button', { name: 'seek 1' }));
      const before = trackOf(readProbe().play, ROOT, B2);

      await dragToken(B2);

      expect(trackOf(readProbe().play, ROOT, B2)).toEqual(before);
      expect(screen.getByText(REFUSED)).toHaveAttribute('role', 'status');
    });

    it('accepts a swap: the other ball leaves the player as this one arrives', async () => {
      // P2 holds the first ball until 1, then passes it to P1. B2 reaches P2 at 1.
      const play = twoBalls(
        [
          { t: 0, attachedTo: P2 },
          { t: 1, attachedTo: P2 },
          { t: 1.5, attachedTo: P1 },
        ],
        [{ t: 0, position: { x: 20, y: 3 } }],
      );
      renderEditor(
        play,
        <>
          <HintedLayer />
          <SeekTo t={1} />
        </>,
      );
      await userEvent.click(screen.getByRole('button', { name: 'seek 1' }));

      await dragToken(B2);

      expect(trackOf(readProbe().play, ROOT, B2)).toContainEqual({ t: 1, attachedTo: P2 });
      expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
    });

    describe('a swap pass drawn with two drops', () => {
      const FAR = { x: 20, y: 7.5 };

      // Places a player at 2: at the centre, where the next drop lands, or away from it. One
      // write per click, each on the play the last one left.
      function Place({ id, to }: { id: PlayerId; to: 'centre' | 'away' }) {
        const { setKeyframe } = useEditorContext();

        return (
          <button
            type="button"
            onClick={() => setKeyframe(ROOT, id, 2, to === 'centre' ? CENTRE : FAR)}
          >
            {to} {id}
          </button>
        );
      }

      const centre = async (at: PlayerId, away: PlayerId) => {
        await userEvent.click(screen.getByRole('button', { name: `away ${away}` }));
        await userEvent.click(screen.getByRole('button', { name: `centre ${at}` }));
      };

      // P1 holds the first ball and P2 the second, each from a single keyframe: to the end.
      const holdingToTheEnd = twoBalls([{ t: 0, attachedTo: P1 }], [{ t: 0, attachedTo: P2 }]);
      const severalBalls = () =>
        validatePlay(readProbe().play).filter((i) => i.code === 'player-holds-several-balls');

      const swap = async (first: { ball: string; on: PlayerId; from: PlayerId }) => {
        // The live play, so the second drop sees where the players were moved to.
        renderEditor(
          holdingToTheEnd,
          <LivePlayback>
            <HintedLayer />
            <SeekTo t={2} />
            {[P1, P2].map((id) => (
              <Fragment key={id}>
                <Place id={id} to="centre" />
                <Place id={id} to="away" />
              </Fragment>
            ))}
          </LivePlayback>,
          { wrapPlayback: false },
        );
        await userEvent.click(screen.getByRole('button', { name: 'seek 2' }));
        await centre(first.on, first.from);

        await dragToken(first.ball);

        expect(trackOf(readProbe().play, ROOT, first.ball as BallId)).toContainEqual({
          t: 2,
          attachedTo: first.on,
        });
        expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
        // Until the other ball goes back, the player holds both: the play says so.
        expect(severalBalls()).not.toEqual([]);

        const second = first.ball === 'ball' ? B2 : 'ball';
        await centre(first.from, first.on);
        await dragToken(second);

        expect(trackOf(readProbe().play, ROOT, second)).toContainEqual({
          t: 2,
          attachedTo: first.from,
        });
        expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
        expect(severalBalls()).toEqual([]);
      };

      it('accepts the first ball given first', async () => {
        await swap({ ball: 'ball', on: P2, from: P1 });
      });

      it('accepts the second ball given first', async () => {
        await swap({ ball: B2, on: P1, from: P2 });
      });
    });

    it('still refuses a ball on a player who holds another one until later', async () => {
      // P2 holds the first ball from 0 to 4: a second one dropped at 2 would be held with it.
      const play = twoBalls(
        [
          { t: 0, attachedTo: P2 },
          { t: 4, attachedTo: P2 },
        ],
        [{ t: 0, position: { x: 20, y: 3 } }],
      );
      renderEditor(
        play,
        <>
          <HintedLayer />
          <SeekTo t={2} />
        </>,
      );
      await userEvent.click(screen.getByRole('button', { name: 'seek 2' }));
      const before = trackOf(readProbe().play, ROOT, B2);

      await dragToken(B2);

      expect(trackOf(readProbe().play, ROOT, B2)).toEqual(before);
      expect(screen.getByText(REFUSED)).toHaveAttribute('role', 'status');
    });

    // The first ball leaves P1 at 0 and lands at 4; P1 catches the second ball from 1 to 2. A
    // drop of the first ball at 3 makes P1 keep it until 2.5 (rule 1), over that catch.
    const previousHolderPlay = (base: (play: Play) => Play) =>
      base(
        withBalls({
          ball: [
            { t: 0, attachedTo: P1 },
            { t: 4, position: { x: 24, y: 4 } },
          ],
          [B2]: [
            { t: 0, position: { x: 20, y: 3 } },
            { t: 1, attachedTo: P1 },
            { t: 2, attachedTo: P1 },
            { t: 2.2, position: { x: 20, y: 3 } },
          ],
        }),
      );

    it.each([
      ['held by another player', centreP2],
      ['released on the court', (play: Play) => play],
    ])('refuses a drop that makes the previous holder keep two balls: %s', async (_case, base) => {
      renderEditor(
        previousHolderPlay(base),
        <>
          <HintedLayer />
          <SeekTo t={3} />
        </>,
      );
      await userEvent.click(screen.getByRole('button', { name: 'seek 3' }));
      const before = trackOf(readProbe().play, ROOT, 'ball');

      await dragToken('ball');

      expect(trackOf(readProbe().play, ROOT, 'ball')).toEqual(before);
      expect(screen.getByText(REFUSED)).toHaveAttribute('role', 'status');
    });

    it('takes the hint away at the next press on the court', async () => {
      renderEditor(centreP2(threeBalls), <HintedLayer />);
      await dragToken(B2);
      expect(screen.getByText(REFUSED)).toBeInTheDocument();

      await userEvent.click(screen.getByTestId(`edit-token-${P1}`));

      expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
    });

    it('takes the hint away when the clock moves to another time', async () => {
      renderEditor(
        centreP2(threeBalls),
        <>
          <HintedLayer />
          <SeekTo t={2} />
        </>,
      );
      await dragToken(B2);
      expect(screen.getByText(REFUSED)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'seek 2' }));

      expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
    });

    it('takes the hint away when another variant is shown', async () => {
      const play = centreP2(threeBalls);
      renderEditor(
        { ...play, branches: [...play.branches, ...fixturePlay.branches.slice(1)] },
        <>
          <HintedLayer />
          <SelectBranch branchId={SWITCH} />
        </>,
      );
      await dragToken(B2);
      expect(screen.getByText(REFUSED)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: `select ${SWITCH}` }));

      expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
    });

    it('takes the hint away when the play changes under it', async () => {
      function AddBall() {
        const { addBall } = useEditorContext();

        return (
          <button type="button" onClick={addBall}>
            add ball
          </button>
        );
      }
      renderEditor(
        centreP2(threeBalls),
        <>
          <HintedLayer />
          <AddBall />
        </>,
      );
      await dragToken(B2);
      expect(screen.getByText(REFUSED)).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'add ball' }));

      expect(screen.queryByText(REFUSED)).not.toBeInTheDocument();
    });

    it('shows the hint beside the court in the editor', async () => {
      stubViewportWidth(1440);
      renderEditor(centreP2(threeBalls), <PlayEditor />, { wrapPlayback: false });
      await enterEditMode();

      await dragToken(B2);

      expect(await screen.findByText(REFUSED)).toHaveAttribute('role', 'status');
    });

    it('offers no ball to drag in a play with no ball', () => {
      renderEditor({ ...threeBalls, balls: [] }, layer);

      expect(screen.queryByTestId('edit-token-ball')).not.toBeInTheDocument();
      expect(screen.queryByTestId(`edit-token-${B2}`)).not.toBeInTheDocument();
      expect(screen.getByTestId(`edit-token-${P1}`)).toBeInTheDocument();
    });

    it('edits a play whose first ball was removed', async () => {
      const play = withBalls({ [B2]: [{ t: 0, position: { x: 20, y: 3 } }] });
      renderEditor(play, layer);

      expect(screen.queryByTestId('edit-token-ball')).not.toBeInTheDocument();
      await dragToken(B2);

      expect(trackOf(readProbe().play, ROOT, B2)).toEqual([{ t: 0, position: CENTRE }]);
    });
  });
});
