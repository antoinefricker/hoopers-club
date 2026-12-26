import { ballLabel, ballsOf } from './ball';
import type { Play } from './types';

/** The parts of an entity that decide what to call it. `Player` satisfies it, as does a row. */
export interface NameableEntity {
  team: 'offense' | 'defense' | 'ball';
  number: string;
  label?: string;
}

/**
 * What to call an entity on screen: the coach's own name for it, or the side and the number
 * when they have not given one.
 *
 * One function for every surface that names a player — the timeline's gutter, the court's drag
 * targets, the selection bar, the reordering announcements, the list of problems — so a player
 * renamed in one place is renamed everywhere, and the fallback cannot drift between them.
 *
 * A name of nothing but spaces counts as no name: trusted, it would leave a row visibly blank
 * with nothing to read and nothing to say out loud.
 *
 * The side is in the fallback because both teams number 1..5 on their own, so a bare "2" named
 * two different players. A ball falls back to `ballLabel`: « Ballon », then « Ballon 2 »…
 */
export function entityName(entity: NameableEntity): string {
  const given = entity.label?.trim() ?? '';
  if (given !== '') return given;

  // A ball row carries its number as a string, like a player's; anything that is not a number
  // reads as the first ball, which is how a row written before balls were numbered names it.
  if (entity.team === 'ball') return ballLabel({ id: 'ball', number: Number(entity.number) || 1 });

  return entity.team === 'offense' ? `Attaque ${entity.number}` : `Défense ${entity.number}`;
}

/**
 * An id inside a message, between backticks: the screen draws what is between them as code, so
 * an id is told apart from the words around it. The engine keeps to plain text; this is the
 * only mark it writes.
 */
export function idMark(id: string): string {
  return `\`${id}\``;
}

/** The names the list of problems uses in place of ids. An id that names nothing is kept, marked as an id. */
export interface PlayNames {
  /** A player or a ball: « Attaque 2 », « Ballon 2 » or the coach's own name. */
  entity: (id: string) => string;
  /** A variant, by its name. */
  branch: (id: string) => string;
  /** A step, by its name. */
  step: (id: string) => string;
  /** A screen, which has no name of its own: who it is set by and for. */
  screen: (id: string) => string;
  /** An id that is repeated: its name when it has one, and the id that is repeated, marked. */
  repeated: (name: string, id: string) => string;
}

function named(label: string | undefined, id: string): string {
  const text = label?.trim() ?? '';
  return text === '' ? idMark(id) : text;
}

/** The first of the entries that share an id: it is the one the rest of the play means. */
function firstById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  const byId = new Map<string, T>();
  for (const item of items) if (!byId.has(item.id)) byId.set(item.id, item);
  return byId;
}

export function namesOf(play: Play): PlayNames {
  const players = firstById(play.players);
  const balls = firstById(ballsOf(play));
  const branches = firstById(play.branches);
  const steps = firstById(play.branches.flatMap((branch) => branch.steps));
  const screens = firstById(play.branches.flatMap((branch) => branch.screens));

  const entity = (id: string): string => {
    const player = players.get(id);
    if (player !== undefined) return entityName(player);
    const ball = balls.get(id);
    return ball === undefined ? idMark(id) : ballLabel(ball);
  };

  return {
    entity,
    branch: (id) => named(branches.get(id)?.name, id),
    step: (id) => named(steps.get(id)?.name, id),
    screen: (id) => {
      const screen = screens.get(id);
      return screen === undefined
        ? idMark(id)
        : `écran de ${entity(screen.screenerId)} pour ${entity(screen.beneficiaryId)}`;
    },
    repeated: (name, id) => (name === idMark(id) ? name : `${name} (${idMark(id)})`),
  };
}
