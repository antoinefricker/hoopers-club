import type { Role } from '@hoopers-club/core/access/types';
import { MAX_TITLE_LENGTH } from '@hoopers-club/core/pages/schemas';
import type { PublicationStatus } from '@hoopers-club/core/pages/types';
import type { Play } from '@hoopers-club/core/plays/engine/index';
import type { ScopeOption } from '@hoopers-club/core/plays/types';
import { type FormEvent, type ReactElement, useMemo, useState } from 'react';
import { Form, useBlocker, useNavigation } from 'react-router';

import { BackButton } from '~/components/back-button';
import { DeleteItemButton } from '~/components/delete-item-button';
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
import { Callout } from '~/components/ui/callout';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { useActionToast } from '~/hooks/use-action-toast';
import { useFlashToast } from '~/hooks/use-flash-toast';

import { audienceLabel, type PublicationState } from '../pages/publication';
import { PublicationBadge } from '../pages/publication-badge';
import { ActionsMenu } from './editor/actions-menu';
import { CreatePlayDialog } from './editor/create-play-dialog';
import { EditorContextProvider } from './editor/editor-context-provider';
import { ModeToggle } from './editor/mode-toggle';
import { openedPlay } from './editor/opened-play';
import { PlayEditor } from './editor/play-editor';
import { useEditorContext } from './editor/use-editor-context';

/** The fields of the form, as the strings the inputs hold. */
export type PlayFormValues = {
  title: string;
  /** The drawing: its court, its variants and its animation. */
  document: Play;
  publicationStatus: PublicationStatus;
  /** `none` or a scope id. */
  scope: string;
  minRole: string;
  /** The version of the play when it was loaded; 1 for a new play. */
  version: number;
};

/** What an action answers: a message to show, as a success or as an error. */
export type PlayFormResult = { ok: boolean; message: string } | undefined;

type PlayFormProps = {
  mode: 'create' | 'edit';
  values: PlayFormValues;
  /** The scopes the person may choose, and whether "no scope" is one of the choices. */
  scopeOptions: ScopeOption[];
  canBeUnscoped: boolean;
  /** Whether the person may change the scope of a play that exists (a manager). */
  canChangeScope: boolean;
  /** The roles the person may restrict the play to. */
  roles: Role[];
  /** Whether the person may change the status (a manager). */
  canPublish: boolean;
  /** The state of the play as saved, shown beside the publication tab; a new play is a draft. */
  publicationState?: PublicationState;
  /** Whether the person may delete the play. */
  canDelete?: boolean;
  /** A confirmation to show above the form, like "Le système a été créé.". */
  notice?: string;
  /**
   * The editor mode to open in, and how to learn of a change. The route keeps it, since saving
   * remounts the form (`key={values.version}`) and the mode would otherwise go back to Play.
   */
  editorMode?: 'play' | 'edit';
  onEditorModeChange?: (mode: 'play' | 'edit') => void;
  result: PlayFormResult;
};

const STATUS_OPTIONS: { value: PublicationStatus; label: string }[] = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'published', label: 'Publié' },
  { value: 'withdrawn', label: 'Retiré' },
];

type PlayTab = 'play' | 'publication';

const TABS: { value: PlayTab; label: string }[] = [
  { value: 'play', label: 'Système' },
  { value: 'publication', label: 'Publication et accès' },
];

/**
 * Panels stay mounted when hidden: their fields are still submitted, and the inputs that hold
 * their own value keep it while another tab is open.
 */
const tabContent = 'mt-4 data-[state=inactive]:hidden';

/**
 * The play form: its title, its drawing and its audience, saved by one button. Render it with
 * `key={values.version}`: a new version starts the form over from what was saved.
 */
export function PlayForm(props: PlayFormProps): ReactElement {
  // What the editor opens with, kept to tell later whether the drawing was changed.
  const opened = useMemo(() => openedPlay(props.values.document), [props.values.document]);

  return (
    <EditorContextProvider
      initialPlay={opened}
      {...(props.editorMode ? { initialMode: props.editorMode } : {})}
      {...(props.onEditorModeChange ? { onModeChange: props.onEditorModeChange } : {})}
    >
      <PlayFormBody {...props} opened={opened} />
    </EditorContextProvider>
  );
}

function PlayFormBody({
  opened,
  mode,
  values,
  scopeOptions,
  canBeUnscoped,
  canChangeScope,
  roles,
  canPublish,
  publicationState = 'draft',
  canDelete = false,
  notice,
  result,
}: PlayFormProps & { opened: Play }): ReactElement {
  useActionToast(result);
  useFlashToast(notice, 'creee');
  const navigation = useNavigation();
  const saving = navigation.state === 'submitting';

  // A play that exists opens with every panel closed; a new play starts on its required fields.
  const [tab, setTab] = useState<PlayTab | ''>(mode === 'edit' ? '' : 'play');
  const [scope, setScope] = useState(values.scope);
  const [formDirty, setFormDirty] = useState(false);
  // A new system starts by asking for its court and its starting lineup.
  const [choosingCourt, setChoosingCourt] = useState(mode === 'create');
  // The drawing lives in the editor, outside the form's fields: it is posted as one field, and a
  // change to it counts as unsaved like any other.
  const { play, renamePlay } = useEditorContext();
  const dirty = formDirty || play !== opened;

  // Leaving with unsaved changes asks first. Saving goes to the same address, so it passes.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  const scopeLocked = mode === 'edit' && !canChangeScope;

  // A field the browser refuses may sit in a hidden panel: open that panel so it can be reached.
  function revealInvalid(event: FormEvent<HTMLFormElement>) {
    const panel =
      event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-tab]') : null;
    if (panel?.dataset.tab) setTab(panel.dataset.tab as PlayTab);
  }

  const roleOptions: Role[] = roles.includes(values.minRole as Role)
    ? roles
    : [...roles, values.minRole as Role];
  const scopeLabel =
    scope === 'none'
      ? 'Aucun périmètre'
      : (scopeOptions.find((item) => item.id === scope)?.label ?? '');

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {mode === 'create' && (
        <CreatePlayDialog
          opened={choosingCourt}
          onClose={() => setChoosingCourt(false)}
          hideDiscardWarning
        />
      )}
      <Form
        method="post"
        onChange={() => setFormDirty(true)}
        onInvalidCapture={revealInvalid}
        className="grid grid-cols-[minmax(0,1fr)] gap-6"
      >
        <input type="hidden" name="intent" value="save" />
        <input type="hidden" name="expectedVersion" value={values.version} />
        <input type="hidden" name="data" value={JSON.stringify(play)} />

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <BackButton to="/admin/systemes" />
            <div>
              <h1 className="text-3xl font-bold">
                {mode === 'create' ? 'Nouveau système' : 'Modifier le système'}
              </h1>
              {mode === 'edit' && <p className="text-muted-foreground">{values.title}</p>}
            </div>
          </div>
          <div className="flex gap-2">
            <ModeToggle />
            <ActionsMenu />
            {mode === 'edit' && canDelete && (
              <DeleteItemButton
                label="Supprimer le système"
                title={`Supprimer le système « ${values.title} » ?`}
                description="Cette action est définitive : le système et son animation sont supprimés."
              />
            )}
          </div>
        </div>

        <Callout>
          <Tabs value={tab} onValueChange={(value) => setTab(value as PlayTab)}>
            <TabsList variant="line" aria-label="Réglages du système">
              {TABS.map((item) => (
                <TabsTrigger key={item.value} value={item.value}>
                  {item.label}
                  {item.value === 'publication' && (
                    <PublicationBadge compact masculine state={publicationState} />
                  )}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="play" forceMount data-tab="play" className={tabContent}>
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="play-title">Titre</Label>
                  <Input
                    id="play-title"
                    name="title"
                    required
                    maxLength={MAX_TITLE_LENGTH}
                    defaultValue={values.title}
                    // The drawing carries the name too, which its court is labelled with.
                    onChange={(event) => renamePlay(event.currentTarget.value)}
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent
              value="publication"
              forceMount
              data-tab="publication"
              className={tabContent}
            >
              <div className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-12">
                  <div className="grid content-start gap-2 sm:col-span-2">
                    <Label htmlFor="play-status">État</Label>
                    <NativeSelect
                      id="play-status"
                      name={canPublish ? 'publicationStatus' : undefined}
                      defaultValue={values.publicationStatus}
                      disabled={!canPublish}
                      className="w-full"
                    >
                      {STATUS_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </NativeSelect>
                    {!canPublish && (
                      <input
                        type="hidden"
                        name="publicationStatus"
                        value={values.publicationStatus}
                      />
                    )}
                  </div>
                  <div className="grid content-start gap-2 sm:col-span-3 sm:col-start-7">
                    <Label htmlFor="play-scope">Périmètre</Label>
                    {scopeLocked ? (
                      <>
                        <NativeSelect id="play-scope" disabled className="w-full">
                          <option>{scopeLabel}</option>
                        </NativeSelect>
                        <input type="hidden" name="scope" value={scope} />
                        <p className="text-xs text-muted-foreground">
                          Seul un gestionnaire peut changer le périmètre d’un système.
                        </p>
                      </>
                    ) : (
                      <NativeSelect
                        id="play-scope"
                        name="scope"
                        value={scope}
                        onChange={(event) => setScope(event.target.value)}
                        className="w-full"
                      >
                        {(canBeUnscoped || scope === 'none') && (
                          <option value="none">Aucun périmètre</option>
                        )}
                        {scopeOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </NativeSelect>
                    )}
                  </div>
                  <div className="grid content-start gap-2 sm:col-span-3">
                    <Label htmlFor="play-role">Visible par</Label>
                    <NativeSelect
                      id="play-role"
                      name="minRole"
                      defaultValue={values.minRole}
                      className="w-full"
                    >
                      {roleOptions.map((option) => (
                        <option key={option} value={option}>
                          {audienceLabel(option)}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>
                {!canPublish && (
                  <p className="text-xs text-muted-foreground">
                    Seul un gestionnaire peut publier ou retirer un système.
                  </p>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </Callout>

        <section aria-label="Dessin" className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <PlayEditor />
        </section>

        <div>
          <Button type="submit" variant="accent" disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>

        <AlertDialog open={blocker.state === 'blocked'}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Quitter sans enregistrer ?</AlertDialogTitle>
              <AlertDialogDescription>
                Les modifications de ce système seront perdues.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel type="button" onClick={() => blocker.reset?.()}>
                Rester sur la page
              </AlertDialogCancel>
              <AlertDialogAction type="button" onClick={() => blocker.proceed?.()}>
                Quitter
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Form>
    </div>
  );
}
