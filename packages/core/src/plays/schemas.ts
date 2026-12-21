// Zod schemas shared by the form and the mutations, and the reading of the play document.
import { z } from 'zod';

import { ROLES } from '../access/types';
import { MAX_TITLE_LENGTH } from '../pages/schemas';
import { PUBLICATION_STATUSES } from '../pages/types';
import { extentOf, type Play, type PlayId, validatePlay } from './engine';
import { PlayError } from './errors';

/** The version of the document format written into every new row. */
export const PLAY_SCHEMA_VERSION = 1;

/**
 * The parts of a document without which the engine cannot even read it. The engine's own checks
 * (`validatePlay`) report everything else as issues, so a half-drawn play can be kept as a draft.
 */
const documentSchema = z.looseObject({
  court: z.enum(['fiba', 'nba']),
  extent: z.enum(['full', 'half']).optional(),
  duration: z.number().finite().nonnegative().optional(),
  players: z.array(z.looseObject({})),
  branches: z.array(z.looseObject({})),
  rootBranchId: z.string().min(1),
});

/** Reads a document that came from a form or a request: its shape, not its animation rules. */
export function parsePlayDocument(raw: unknown): Play {
  const parsed = documentSchema.safeParse(raw);
  if (!parsed.success) throw new PlayError('invalid_document');
  return parsed.data as unknown as Play;
}

/**
 * The document as it is stored: the title of the row is its name and the id is the row's, so the
 * copies out of the document (name, court, extent) can never disagree with it.
 */
export function normalizeDocument(raw: unknown, id: string, title: string): Play {
  const play = parsePlayDocument(raw);
  return { ...play, id: id as PlayId, name: title };
}

/** What the columns copy out of a document. */
export function documentColumns(play: Play): { court: Play['court']; extent: 'full' | 'half' } {
  return { court: play.court, extent: extentOf(play) };
}

/** The issues of the engine, for a play that is about to be published. */
export function documentIssues(play: Play) {
  return validatePlay(play);
}

/** What an editor gives for a play. The rules decide what each person may change. */
export const playInputSchema = z.strictObject({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
  publicationStatus: z.enum(PUBLICATION_STATUSES),
  /** Null: no scope. */
  scopeId: z.uuid().nullable(),
  minRole: z.enum(ROLES),
  /** The play document of the editor. */
  data: z.unknown(),
});

export const updatePlayInputSchema = playInputSchema.extend({
  /** The version of the play when the editor was loaded. */
  expectedVersion: z.int().positive(),
});

export type PlayInput = z.output<typeof playInputSchema>;
export type UpdatePlayInput = z.output<typeof updatePlayInputSchema>;

/**
 * Checks an input and gives `invalid_input` for anything that does not match. A new play has no
 * version to compare, so an `expectedVersion` is dropped here.
 */
export function parsePlayInput(raw: unknown): PlayInput {
  let fields = raw;
  if (typeof raw === 'object' && raw !== null) {
    fields = { ...raw } as Record<string, unknown>;
    delete (fields as Record<string, unknown>).expectedVersion;
  }
  const parsed = playInputSchema.safeParse(fields);
  if (!parsed.success) throw new PlayError('invalid_input');
  return parsed.data;
}

export function parseUpdatePlayInput(raw: unknown): UpdatePlayInput {
  const parsed = updatePlayInputSchema.safeParse(raw);
  if (!parsed.success) throw new PlayError('invalid_input');
  return parsed.data;
}
