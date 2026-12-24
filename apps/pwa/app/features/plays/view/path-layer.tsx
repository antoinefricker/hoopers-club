import { useContext, useMemo } from 'react';

import { ballPathSegments, dribblePathD, playerPathSegments } from './geometry/paths';
import { screenMarks } from './geometry/screens';
import { DRIBBLE_AMPLITUDE, DRIBBLE_WAVELENGTH } from './path-symbols';
import { HiddenEntitiesContext, NOTHING_HIDDEN } from './use-hidden-entities-context';
import { usePlaybackContext } from './use-playback-context';

/**
 * Static: reads only the stable playback context, so it never re-renders while time advances.
 * Takes no court-view props, so toggling half court cannot alter any geometry here. The path
 * strings are memoised on the timeline, so play and pause (which re-render this component via
 * the stable context) cost nothing; only a new resolved timeline recomputes them.
 */
export function PathLayer() {
  const { timeline } = usePlaybackContext();
  // Read the context directly rather than through the hook: these layers still render without
  // a provider around them (the 1b tests do), and then nothing is hidden because nothing
  // offers to hide it. `PlayCanvas` reads `EditorContext` the same way, for the same reason.
  const hidden = useContext(HiddenEntitiesContext)?.hidden ?? NOTHING_HIDDEN;

  const { players, pass, screens } = useMemo(() => {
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
        return d === '' ? [] : [{ key: `${player.id}-${index}`, kind: segment.kind, d }];
      });
      return { id: player.id, team: player.team, segments };
    });

    // A held ball rides its carrier, so drawing it would paint over the carrier's own symbol
    // (hiding a dribble's wave). Only the pass is a ball symbol. Each ball has its own, so that
    // hiding one ball takes its flights and no other ball's.
    const pass = timeline.balls.flatMap((ball) =>
      ballPathSegments(timeline, ball.id)
        .filter((segment) => segment.inFlight)
        .map((segment, index) => ({ key: `${ball.id}-${index}`, ballId: ball.id, d: segment.d })),
    );

    // Drawn for the whole play, not only while a screen is live: a paused frame should read as a
    // complete diagram, and a screen is as much a part of the set as the cuts around it.
    const screenerTeam = new Map(timeline.players.map((player) => [player.id, player.team]));
    const screens = screenMarks(timeline).map((mark) => ({
      ...mark,
      team: screenerTeam.get(mark.screenerId),
    }));

    return { players, pass, screens };
  }, [timeline]);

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
            {player.segments.map((segment) => (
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
        .filter((mark) => !hidden.has(mark.screenerId))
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
        .filter((segment) => !hidden.has(segment.ballId))
        .map((segment) => (
          <path
            key={segment.key}
            data-testid="ball-path"
            data-ball-id={segment.ballId}
            d={segment.d}
            stroke="#fd7e14"
            strokeDasharray="0.3 0.2"
            markerEnd="url(#arrowhead)"
          />
        ))}
    </g>
  );
}
