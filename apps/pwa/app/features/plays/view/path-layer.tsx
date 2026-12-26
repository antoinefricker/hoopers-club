import { useContext, useMemo } from 'react';

import type { StepItem } from './current-step';
import { ballPathSegments, dribblePathD, playerPathSegments } from './geometry/paths';
import { screenMarks } from './geometry/screens';
import { DRIBBLE_AMPLITUDE, DRIBBLE_WAVELENGTH, PASS_DASH } from './path-symbols';
import { useCurrentSteps } from './use-current-steps';
import { HiddenEntitiesContext, NOTHING_HIDDEN } from './use-hidden-entities-context';
import { usePathDisplay } from './use-path-display-context';
import { usePlaybackContext } from './use-playback-context';

/**
 * Static: reads only the stable playback context, so it never re-renders while time advances.
 * Takes no court-view props, so toggling half court cannot alter any geometry here. The path
 * strings are memoised on the timeline, so play and pause (which re-render this component via
 * the stable context) cost nothing; only a new resolved timeline recomputes them.
 *
 * The display mode decides what of that geometry is drawn: all of it, only the current step of
 * each player and ball (this layer renders again when a movement starts, not with the clock), or
 * none.
 */
export function PathLayer() {
  const { timeline } = usePlaybackContext();
  const { mode } = usePathDisplay();
  // Read the context directly rather than through the hook: these layers still render without
  // a provider around them (the 1b tests do), and then nothing is hidden because nothing
  // offers to hide it. `PlayCanvas` reads `EditorContext` the same way, for the same reason.
  const hidden = useContext(HiddenEntitiesContext)?.hidden ?? NOTHING_HIDDEN;

  const { players, pass, screens, items } = useMemo(() => {
    const players = timeline.players.map((player) => {
      const spans = timeline.spans[player.id] ?? [];
      const segments = playerPathSegments(timeline, player.id).flatMap((segment, index) => {
        const span = spans[index];
        // A standing-still span has no direction to point an arrow in; it has no symbol.
        if (segment.kind === 'idle' || span === undefined) {
          return [];
        }
        const d =
          segment.kind === 'dribble'
            ? dribblePathD(span, DRIBBLE_AMPLITUDE, DRIBBLE_WAVELENGTH)
            : segment.d;
        // A zero-length dribble has nothing to draw.
        return d === ''
          ? []
          : [
              {
                key: `${player.id}-${index}`,
                kind: segment.kind,
                d,
                fromT: span.fromT,
                toT: span.toT,
              },
            ];
      });
      return { id: player.id, team: player.team, segments };
    });

    // A held ball rides its carrier, so drawing it would paint over the carrier's own symbol
    // (hiding a dribble's wave). Only the pass is a ball symbol. Each ball has its own, so that
    // hiding one ball takes its flights and no other ball's.
    const pass = timeline.balls.flatMap((ball) =>
      ballPathSegments(timeline, ball.id)
        .filter((segment) => segment.inFlight)
        .map((segment, index) => ({
          key: `${ball.id}-${index}`,
          ballId: ball.id,
          d: segment.d,
          flight: segment.flight ?? 'shot',
          fromT: segment.fromT,
          toT: segment.toT,
        })),
    );

    // Drawn for the whole play, not only while a screen is live: a paused frame should read as a
    // complete diagram, and a screen is as much a part of the set as the cuts around it.
    const screenerTeam = new Map(timeline.players.map((player) => [player.id, player.team]));
    const screenTimes = new Map(timeline.screens.map((screen) => [screen.id, screen.t]));
    const screens = screenMarks(timeline).map((mark) => ({
      ...mark,
      team: screenerTeam.get(mark.screenerId),
      t: screenTimes.get(mark.id) ?? 0,
    }));

    const items: StepItem[] = [
      ...players.flatMap((player) =>
        player.segments.map((s) => ({ key: s.key, group: player.id, fromT: s.fromT })),
      ),
      ...pass.map((s) => ({ key: s.key, group: s.ballId, fromT: s.fromT })),
      ...screens.map((mark) => ({
        key: mark.id,
        group: `screen-${mark.screenerId}`,
        fromT: mark.t,
      })),
    ];

    return { players, pass, screens, items };
  }, [timeline]);
  const current = useCurrentSteps(items);
  const shown = (key: string) => current === null || current.has(key);

  // Hooks above, the early return below: no mode draws nothing, and the layer is still mounted so
  // that choosing one again needs no new geometry.
  if (mode === 'none') return null;

  return (
    <g fill="none" strokeWidth={0.08} strokeLinecap="round" strokeLinejoin="round">
      {players
        .filter((player) => !hidden.has(player.id))
        .map((player) => (
          <g
            key={player.id}
            data-testid="player-path"
            data-player-id={player.id}
            stroke={player.team === 'offense' ? '#228be6' : '#fa5252'}
          >
            {player.segments
              .filter((segment) => shown(segment.key))
              .map((segment) => (
                <path
                  key={segment.key}
                  data-kind={segment.kind}
                  d={segment.d}
                  markerEnd="url(#arrowhead)"
                />
              ))}
          </g>
        ))}
      {/* A screen's symbol is drawn at its screener's own position, so it goes off the court
          with them: left behind, it marked the floor with no token under it. A hidden
          beneficiary changes nothing — the screener is still there, still setting it. */}
      {screens
        .filter((mark) => !hidden.has(mark.screenerId) && shown(mark.id))
        .map((mark) => (
          <line
            key={mark.id}
            data-testid="screen-mark"
            data-screener-id={mark.screenerId}
            x1={mark.x1}
            y1={mark.y1}
            x2={mark.x2}
            y2={mark.y2}
            stroke={mark.team === 'defense' ? '#fa5252' : '#228be6'}
            strokeWidth={0.16}
          />
        ))}
      {/* A ball's flights go with the ball: hiding it left its dashed arrows on the court,
          where the point of hiding it was to clear them. */}
      {pass
        .filter((segment) => !hidden.has(segment.ballId) && shown(segment.key))
        .map((segment) => (
          <path
            key={segment.key}
            data-testid="ball-path"
            data-ball-id={segment.ballId}
            data-flight={segment.flight}
            d={segment.d}
            stroke="#fd7e14"
            strokeDasharray={segment.flight === 'pass' ? PASS_DASH : undefined}
            markerEnd="url(#arrowhead)"
          />
        ))}
    </g>
  );
}
