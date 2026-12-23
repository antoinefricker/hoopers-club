import { withDurationFloor } from '@hoopers-club/core/plays/document';
import type { Play } from '@hoopers-club/core/plays/engine/index';

import { ensureBall } from './mutations';

/**
 * A stored system as the editor opens it: with a length and a ball on the court, which a system
 * that started empty may still lack. Idempotent, so what is already opened comes back as it is.
 *
 * A screen that compares the drawing with what was saved compares it with this, not with the
 * stored document, or opening a system would already count as a change.
 */
export function openedPlay(play: Play): Play {
  return ensureBall(withDurationFloor(play));
}
