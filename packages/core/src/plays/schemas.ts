// Zod schemas shared by the form and the mutations, and the reading of the play document.
import { z } from 'zod';

import { MAX_SCOPES, ROLES } from '../access/types';
import { MAX_TITLE_LENGTH } from '../pages/schemas';
import { PUBLICATION_STATUSES } from '../pages/types';
import { emptyPlayDocument } from './document';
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
  // Absent on a play written before several balls: `ballsOf` and `rowOrderOf` read that as the
  // implicit first ball. Present, they are read on every draw, so a wrong shape would throw there.
  balls: z
    .array(
      z.looseObject({
        id: z.string().min(1),
        number: z.number().int(),
        label: z.string().optional(),
      }),
    )
    .optional(),
  rowOrder: z.array(z.string()).optional(),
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
  /** Any number of distinct scopes; none means no scope. */
  scopeIds: z
    .array(z.uuid())
    .max(MAX_SCOPES)
    .refine((ids) => new Set(ids).size === ids.length),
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

/** Something that reads form values by name, like `FormData`. */
export type FormValues = { get(name: string): unknown; getAll?(name: string): unknown[] };

/**
 * Reads the play form. Text fields are strings and the scopes are repeated `scopeIds` fields. The
 * document comes from the `data` field (JSON) when the form carries one, which is what the editor
 * sends; without it the document is `base` (the play as stored) or an empty one, with the court
 * and the extent of the form. A new play has no `expectedVersion`, so it reads as 1 and
 * `createPlay` ignores it. Anything that does not match gives `invalid_input` or
 * `invalid_document`.
 */
export function parsePlayForm(form: FormValues, base?: Play): UpdatePlayInput {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const version = Number.parseInt(text('expectedVersion') || '1', 10);

  const court = text('court');
  const extent = text('extent');
  if (
    (court !== '' && court !== 'fiba' && court !== 'nba') ||
    !['', 'full', 'half'].includes(extent)
  ) {
    throw new PlayError('invalid_input');
  }

  let data: unknown;
  const json = text('data');
  if (json !== '') {
    try {
      data = JSON.parse(json);
    } catch {
      throw new PlayError('invalid_document');
    }
  } else {
    const start = base ?? emptyPlayDocument(court === 'nba' ? 'nba' : 'fiba');
    data = {
      ...start,
      ...(court !== '' ? { court } : {}),
      ...(extent !== '' ? { extent } : {}),
    };
  }

  return parseUpdatePlayInput({
    title: text('title'),
    publicationStatus: text('publicationStatus'),
    scopeIds: (form.getAll?.('scopeIds') ?? []).filter(
      (id): id is string => typeof id === 'string' && id !== '',
    ),
    minRole: text('minRole'),
    data,
    expectedVersion: Number.isFinite(version) ? version : 0,
  });
}
