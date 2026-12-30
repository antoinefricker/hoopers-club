// Errors of the layouts module. The code is stable, so the web app maps each one to a French
// message; the message of the error itself is for logs only.
import type { LayoutDenialReason } from './rules';

export type LayoutErrorCode =
  /** The layout does not exist (or its id is not an id). */
  | 'not_found'
  /** A rule refused the action; `reason` says which one. */
  | 'forbidden'
  /** Someone saved the layout since it was loaded. Nothing was changed. */
  | 'conflict'
  /** A block has a type that is not registered. */
  | 'unknown_block_type'
  /** No rule lets the actor add a block of this type here. */
  | 'block_type_disabled'
  /** The data of a block, or the payload of a save, does not match its schema. */
  | 'invalid_block_data'
  /** The layout would hold more blocks than allowed. */
  | 'too_many_blocks'
  /** Two blocks of a save share an id. */
  | 'duplicate_block_id'
  /** A gallery uses an image that does not exist, that the actor cannot view or that is too restricted for the block. */
  | 'image_not_allowed'
  /** A gallery uses an image that shares no scope with the content that carries the layout. */
  | 'image_out_of_scope'
  /** A locked block was changed, removed or left out. */
  | 'locked_block'
  /** The same block type rule (type, content type, scope and role) already exists. */
  | 'duplicate_rule'
  /** A rule names a block type that is not registered, a scope that does not exist or a role that cannot edit. */
  | 'invalid_rule';

export class LayoutError extends Error {
  constructor(
    readonly code: LayoutErrorCode,
    /** Only for `forbidden`: the rule that refused. */
    readonly reason?: LayoutDenialReason,
  ) {
    super(`Layout operation refused: ${code}${reason ? ` (${reason})` : ''}`);
    this.name = 'LayoutError';
  }
}
