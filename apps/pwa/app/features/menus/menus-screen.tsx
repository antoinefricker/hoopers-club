import type { MenuForEditing, MenuKey } from '@hoopers-club/core/menus/types';
import { type ReactElement, useCallback, useState } from 'react';
import { Link, useBlocker } from 'react-router';

import { HelpDialog } from '~/components/help-dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { useActionToast } from '~/hooks/use-action-toast';

import { type MenuActionData, MenuEditor } from './menu-editor';

/** The menus, with the name shown in the tabs and the value of `?menu=` in the address. */
export const MENU_TABS: { key: MenuKey; param: string; label: string }[] = [
  { key: 'main', param: 'principal', label: 'Menu principal' },
  { key: 'footer', param: 'pied-de-page', label: 'Pied de page' },
];

type MenusScreenProps = {
  menu: MenuForEditing;
  result: MenuActionData;
};

/** The administration screen of the menus: a choice of menu and the editor of the chosen one. */
export function MenusScreen({ menu, result }: MenusScreenProps): ReactElement {
  // Told here and not in the editor: the editor is made again after a save that worked, and a new
  // editor would show the same answer a second time.
  useActionToast(result);
  const [dirty, setDirty] = useState(false);
  const onDirtyChange = useCallback((next: boolean) => setDirty(next), []);

  // The editor starts over from the stored menu after a save that worked, and not after a refusal:
  // the person keeps what they typed. `epoch` changes the editor's key to make it start over.
  // It waits for the stored menu to arrive (a new version): the answer of the save can come before
  // the menu is read again, and an editor started from the old menu would send the old version.
  const stored = `${menu.key}:${menu.version}`;
  const [lastResult, setLastResult] = useState(result);
  const [epoch, setEpoch] = useState(0);
  const [started, setStarted] = useState(stored);
  const [saved, setSaved] = useState(false);
  if (result !== lastResult) {
    setLastResult(result);
    if (result?.ok) setSaved(true);
  }
  if (saved && stored !== started) {
    setStarted(stored);
    setSaved(false);
    setEpoch((current) => current + 1);
    // The new editor starts clean and only reports a change, so it would never tell us that the
    // unsaved changes are gone.
    setDirty(false);
  } else if (!saved && menu.key !== started.split(':')[0]) {
    // Another menu was chosen: its editor has its own key.
    setStarted(stored);
  }

  // Leaving with unsaved changes asks first. Saving goes to the same address, so it passes; the
  // other menu is another address (`?menu=`), so it asks too.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname + currentLocation.search !==
        nextLocation.pathname + nextLocation.search,
  );

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">Menus</h1>
        <div className="flex flex-wrap items-center gap-2">
          <HelpDialog label="Aide sur les menus" title="Les menus">
            Les liens affichés dans l’en-tête et en bas de toutes les pages publiques. Un lien
            n’apparaît que pour les personnes qui peuvent ouvrir sa page.
          </HelpDialog>
          <nav aria-label="Choix du menu" className="flex gap-2">
            {MENU_TABS.map((tab) => (
              <Button key={tab.key} asChild variant={tab.key === menu.key ? 'accent' : 'outline'}>
                <Link
                  to={`?menu=${tab.param}`}
                  aria-current={tab.key === menu.key ? 'page' : undefined}
                >
                  {tab.label}
                </Link>
              </Button>
            ))}
          </nav>
        </div>
      </div>

      <MenuEditor key={`${menu.key}-${epoch}`} menu={menu} onDirtyChange={onDirtyChange} />

      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Quitter sans enregistrer ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les modifications de ce menu ne sont pas enregistrées. Si vous quittez cette page,
              elles seront perdues.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>
              Rester sur la page
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => blocker.proceed?.()}>Quitter</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
