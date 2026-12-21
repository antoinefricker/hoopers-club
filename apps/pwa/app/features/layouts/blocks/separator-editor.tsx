import type { ReactElement } from 'react';

/** A separator has nothing to set: the editor shows the line itself, as the public site does. */
export function SeparatorEditor(): ReactElement {
  return <hr className="my-2 border-border" />;
}
