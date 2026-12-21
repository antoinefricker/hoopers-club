import type { Actor, Role } from '@hoopers-club/core/access/types';
import type { LayoutErrorCode } from '@hoopers-club/core/layouts/errors';
import type { LayoutDenialReason } from '@hoopers-club/core/layouts/rules';
import type { EditableLayout } from '@hoopers-club/core/layouts/types';
import { MAX_SLUG_LENGTH, scopeChangesOnMove } from '@hoopers-club/core/pages/rules';
import {
  MAX_SEO_DESCRIPTION_LENGTH,
  MAX_SEO_TITLE_LENGTH,
  MAX_TITLE_LENGTH,
  RECOMMENDED_SEO_DESCRIPTION_LENGTH,
  RECOMMENDED_SEO_TITLE_LENGTH,
} from '@hoopers-club/core/pages/schemas';
import type {
  EffectivePage,
  ParentOption,
  PublicationStatus,
} from '@hoopers-club/core/pages/types';
import { Eye } from 'lucide-react';
import { type FormEvent, type ReactElement, useCallback, useState } from 'react';
import { Form, Link, useBlocker, useNavigation } from 'react-router';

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

import { ImagePicker, type PickedImage } from '../layouts/image-picker';
import { LayoutEditor } from '../layouts/layout-editor';
import type { ScopeChoiceOption } from './page-options';
import { audienceLabel, type PublicationState, scopeLabel, suggestSlug } from './publication';
import { PublicationBadge } from './publication-badge';

/** The fields of the form, as the strings the inputs hold. */
export type PageFormValues = {
  title: string;
  slug: string;
  parentId: string;
  publicationStatus: PublicationStatus;
  /** `YYYY-MM-DDTHH:mm` in Paris time, or empty. */
  publicationStartDate: string;
  publicationEndDate: string;
  /** `inherit`, `none` or a scope id. */
  scope: string;
  /** Empty means inherit. */
  minRole: string;
  seoTitle: string;
  seoDescription: string;
  seoImage: PickedImage | null;
  /** The version of the page when it was loaded; 1 for a new page. */
  version: number;
};

/** What an action answers: a message, and the layout error the editor shows above the blocks. */
export type PageFormResult =
  | {
      ok: boolean;
      message: string;
      layoutError?: { code: LayoutErrorCode; reason?: LayoutDenialReason };
    }
  | undefined;

type PageFormProps = {
  mode: 'create' | 'edit';
  values: PageFormValues;
  layout: EditableLayout;
  actor: Actor;
  /** The scope the layout is checked against: the effective scope of the page when it was loaded. */
  layoutScopeId: string | null;
  /** Whether the page is the home page: no parent and an empty address. */
  isHome: boolean;
  /** Whether the person may create the home page (and none exists yet). */
  canCreateHome: boolean;
  parentOptions: ParentOption[];
  /** Whether the page may be at the first level. */
  canBeRoot: boolean;
  /** What the page gets from its parent: shown beside the "inherit" choices. */
  inherited: EffectivePage;
  scopes: { id: string; label: string }[];
  /** The roles the person may restrict the page to. */
  roles: Role[];
  /** The scope choices the person may make, or null when only "inherit" is open to them. */
  scopeChoices: ScopeChoiceOption[] | null;
  /** Whether the person may change the status and the dates (a manager). */
  canPublish: boolean;
  /** Whether the person may delete the page. */
  canDelete?: boolean;
  /** Whether the page has sub-pages: it cannot be deleted before they are. */
  hasChildren?: boolean;
  /** The state of the page as saved, shown beside the publication tab; a new page is a draft. */
  publicationState?: PublicationState;
  /** The public address, for the link to the page. */
  publicPath?: string;
  /** A confirmation to show above the form, like "La page a été créée.". */
  notice?: string;
  result: PageFormResult;
};

const STATUS_OPTIONS: { value: PublicationStatus; label: string }[] = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'published', label: 'Publiée' },
  { value: 'withdrawn', label: 'Retirée' },
];

type PageTab = 'page' | 'publication' | 'seo';

const TABS: { value: PageTab; label: string }[] = [
  { value: 'page', label: 'Page' },
  { value: 'publication', label: 'Publication et accès' },
  { value: 'seo', label: 'Référencement et partage' },
];

/**
 * Panels stay mounted when hidden: their fields are still submitted, and the inputs that hold
 * their own value keep it while another tab is open.
 */
const tabContent = 'mt-4 data-[state=inactive]:hidden';

const textarea =
  'min-h-20 w-full rounded-lg border border-input bg-transparent p-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50';

/**
 * The page form: its fields, the SEO block and the layout editor, saved by one button. The layout
 * travels in the `layout` field, so a page and its blocks are saved together. Render it with
 * `key={values.version}`: a new version starts the form over from what was saved.
 */
export function PageForm({
  mode,
  values,
  layout,
  actor,
  layoutScopeId,
  isHome,
  canCreateHome,
  parentOptions,
  canBeRoot,
  inherited,
  scopes,
  roles,
  scopeChoices,
  canPublish,
  canDelete = false,
  hasChildren = false,
  publicationState = 'draft',
  publicPath,
  notice,
  result,
}: PageFormProps): ReactElement {
  useActionToast(result);
  useFlashToast(notice, 'creee');
  const navigation = useNavigation();
  const saving = navigation.state === 'submitting';

  const [title, setTitle] = useState(values.title);
  const [slug, setSlug] = useState(values.slug);
  // A page that exists keeps its address when the title changes: only a new page follows it.
  const [slugTouched, setSlugTouched] = useState(mode === 'edit');
  // Someone who cannot create a first-level page starts on the first parent they may choose.
  const [parentId, setParentId] = useState(
    mode === 'create' && values.parentId === '' && !canBeRoot
      ? (parentOptions[0]?.id ?? '')
      : values.parentId,
  );
  // A page that exists opens with every panel closed; a new page starts on its required fields.
  const [tab, setTab] = useState<PageTab | ''>(mode === 'edit' ? '' : 'page');
  const [home, setHome] = useState(isHome);
  const [scope, setScope] = useState(values.scope);
  const [seoTitle, setSeoTitle] = useState(values.seoTitle);
  const [seoDescription, setSeoDescription] = useState(values.seoDescription);
  const [seoImage, setSeoImage] = useState(values.seoImage);
  const [fieldsDirty, setFieldsDirty] = useState(false);
  const [layoutDirty, setLayoutDirty] = useState(false);
  const dirty = fieldsDirty || layoutDirty;
  const onLayoutDirty = useCallback((next: boolean) => setLayoutDirty(next), []);

  // Leaving with unsaved changes asks first. Saving goes to the same address, so it passes.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  const scopeLabels = new Map(scopes.map((item) => [item.id, item.label]));
  const parent = parentOptions.find((option) => option.id === parentId);
  const inheritedScope = parent ? parent.scopeId : mode === 'edit' ? inherited.scopeId : null;
  const inheritedRole = parent ? parent.minRole : inherited.minRole;

  const moved = mode === 'edit' && !isHome && parentId !== values.parentId;
  const scopeWillChange =
    moved &&
    scopeChangesOnMove(
      { scopeMode: scope === 'inherit' ? 'inherit' : 'none' },
      inherited.scopeId,
      parent ? parent.scopeId : null,
    );
  const addressWillChange =
    mode === 'edit' &&
    !isHome &&
    values.publicationStatus !== 'draft' &&
    (slug !== values.slug || moved);

  // A field the browser refuses may sit in a hidden panel: open that panel so it can be reached.
  function revealInvalid(event: FormEvent<HTMLFormElement>) {
    const panel =
      event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-tab]') : null;
    if (panel?.dataset.tab) setTab(panel.dataset.tab as PageTab);
  }

  function track(event: FormEvent<HTMLFormElement>) {
    // The layout editor reports its own changes, and its inputs would mark the page too.
    if (event.target instanceof HTMLElement && event.target.closest('[data-layout-editor]')) return;
    setFieldsDirty(true);
  }

  const role = values.minRole;
  const roleOptions: Role[] =
    role !== '' && !roles.includes(role as Role) ? [...roles, role as Role] : roles;

  return (
    <Form method="post" onChange={track} onInvalidCapture={revealInvalid} className="grid gap-6">
      <input type="hidden" name="intent" value="save" />
      <input type="hidden" name="expectedVersion" value={values.version} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackButton to="/admin/pages" />
          <div>
            <h1 className="text-3xl font-bold">
              {mode === 'create' ? 'Nouvelle page' : 'Modifier la page'}
            </h1>
            {mode === 'edit' && <p className="text-muted-foreground">{values.title}</p>}
          </div>
        </div>
        <div className="flex gap-2">
          {publicPath !== undefined && (
            <Button asChild variant="outline" size="icon">
              <Link to={publicPath} aria-label="Voir la page" title="Voir la page">
                <Eye aria-hidden="true" />
              </Link>
            </Button>
          )}
          {mode === 'edit' && canDelete && (
            <DeleteItemButton
              label="Supprimer la page"
              title={`Supprimer la page « ${values.title} » ?`}
              description="Cette action est définitive : la page, sa mise en page et ses anciennes adresses sont supprimées."
              {...(hasChildren
                ? { disabledReason: 'Cette page a des sous-pages : supprimez-les d’abord.' }
                : {})}
            />
          )}
        </div>
      </div>

      <Callout>
        <Tabs value={tab} onValueChange={(value) => setTab(value as PageTab)}>
          <TabsList variant="line" aria-label="Réglages de la page">
            {TABS.map((item) => (
              <TabsTrigger key={item.value} value={item.value}>
                {item.label}
                {item.value === 'publication' && (
                  <PublicationBadge compact state={publicationState} />
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="page" forceMount data-tab="page" className={tabContent}>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="page-title">Titre</Label>
                <Input
                  id="page-title"
                  name="title"
                  required
                  maxLength={MAX_TITLE_LENGTH}
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    if (!slugTouched) setSlug(suggestSlug(event.target.value));
                  }}
                />
              </div>

              {mode === 'create' && canCreateHome && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={home}
                    onChange={(event) => {
                      setHome(event.target.checked);
                      if (event.target.checked) {
                        setSlug('');
                        setParentId('');
                      }
                    }}
                  />
                  Cette page est la page d’accueil du site
                </label>
              )}

              <div className="grid gap-2">
                <Label htmlFor="page-slug">Adresse</Label>
                <Input
                  id="page-slug"
                  name="slug"
                  required={!home}
                  disabled={home}
                  maxLength={MAX_SLUG_LENGTH}
                  value={slug}
                  aria-describedby="page-slug-hint"
                  onChange={(event) => {
                    setSlugTouched(true);
                    setSlug(event.target.value);
                  }}
                />
                {home && <input type="hidden" name="slug" value="" />}
                <p id="page-slug-hint" className="text-xs text-muted-foreground">
                  {home
                    ? 'La page d’accueil est à l’adresse « / ».'
                    : 'Lettres minuscules, chiffres et tirets. Elle suit l’adresse de la page parente.'}
                </p>
                {addressWillChange && (
                  <p role="status" className="text-sm text-muted-foreground">
                    Les anciennes adresses seront redirigées.
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="page-parent">Page parente</Label>
                <NativeSelect
                  id="page-parent"
                  name="parentId"
                  disabled={home}
                  value={home ? '' : parentId}
                  onChange={(event) => setParentId(event.target.value)}
                  className="w-full max-w-md"
                >
                  {(canBeRoot || parentId === '') && (
                    <option value="">Aucune (premier niveau)</option>
                  )}
                  {parentOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {'— '.repeat(option.depth - 1)}
                      {option.title}
                    </option>
                  ))}
                </NativeSelect>
                {home && <input type="hidden" name="parentId" value="" />}
                {scopeWillChange && (
                  <p role="status" className="text-sm text-muted-foreground">
                    Le périmètre hérité de cette page va changer.
                  </p>
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="publication" forceMount data-tab="publication" className={tabContent}>
            <div className="grid gap-4">
              <div className="grid gap-4 sm:grid-cols-12">
                <div className="grid content-start gap-2 sm:col-span-2">
                  <Label htmlFor="page-status">État</Label>
                  <NativeSelect
                    id="page-status"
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
                  <Label htmlFor="page-scope">Périmètre</Label>
                  {scopeChoices ? (
                    <NativeSelect
                      id="page-scope"
                      name="scope"
                      value={scope}
                      onChange={(event) => setScope(event.target.value)}
                      className="w-full"
                    >
                      {scopeChoices.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.value === 'inherit'
                            ? `Hériter du parent (${scopeLabel(inheritedScope, scopeLabels)})`
                            : option.label}
                        </option>
                      ))}
                    </NativeSelect>
                  ) : (
                    <>
                      <NativeSelect id="page-scope" disabled className="w-full">
                        <option>
                          {scope === 'inherit'
                            ? `Hérité : ${scopeLabel(inheritedScope, scopeLabels)}`
                            : scope === 'none'
                              ? 'Aucun périmètre'
                              : scopeLabel(scope, scopeLabels)}
                        </option>
                      </NativeSelect>
                      <input type="hidden" name="scope" value={scope} />
                      <p className="text-xs text-muted-foreground">
                        Seul un gestionnaire peut changer le périmètre d’une page.
                      </p>
                    </>
                  )}
                </div>
                <div className="grid content-start gap-2 sm:col-span-3">
                  <Label htmlFor="page-role">Visible par</Label>
                  <NativeSelect
                    id="page-role"
                    name="minRole"
                    defaultValue={values.minRole}
                    className="w-full"
                  >
                    <option value="">Hériter du parent ({audienceLabel(inheritedRole)})</option>
                    {roleOptions.map((option) => (
                      <option key={option} value={option}>
                        {audienceLabel(option)}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-12">
                <div className="grid content-start gap-2 sm:col-span-2">
                  <Label htmlFor="page-start">Publier à partir du</Label>
                  <Input
                    id="page-start"
                    type="datetime-local"
                    name={canPublish ? 'publicationStartDate' : undefined}
                    defaultValue={values.publicationStartDate}
                    disabled={!canPublish}
                  />
                  {!canPublish && (
                    <input
                      type="hidden"
                      name="publicationStartDate"
                      value={values.publicationStartDate}
                    />
                  )}
                </div>
                <div className="grid content-start gap-2 sm:col-span-2">
                  <Label htmlFor="page-end">Retirer à partir du</Label>
                  <Input
                    id="page-end"
                    type="datetime-local"
                    name={canPublish ? 'publicationEndDate' : undefined}
                    defaultValue={values.publicationEndDate}
                    disabled={!canPublish}
                  />
                  {!canPublish && (
                    <input
                      type="hidden"
                      name="publicationEndDate"
                      value={values.publicationEndDate}
                    />
                  )}
                </div>
              </div>
              {!canPublish && (
                <p className="text-xs text-muted-foreground">
                  Seul un gestionnaire peut publier ou retirer une page.
                </p>
              )}
            </div>
          </TabsContent>

          <TabsContent value="seo" forceMount data-tab="seo" className={tabContent}>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="page-seo-title">Titre pour les moteurs de recherche</Label>
                <Input
                  id="page-seo-title"
                  name="seoTitle"
                  maxLength={MAX_SEO_TITLE_LENGTH}
                  value={seoTitle}
                  onChange={(event) => setSeoTitle(event.target.value)}
                  aria-describedby="page-seo-title-count"
                />
                <p id="page-seo-title-count" className="text-xs text-muted-foreground">
                  {seoTitle.length} caractères sur {RECOMMENDED_SEO_TITLE_LENGTH} recommandés. À
                  défaut, le titre de la page est utilisé.
                </p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="page-seo-description">Description</Label>
                <textarea
                  id="page-seo-description"
                  name="seoDescription"
                  rows={3}
                  maxLength={MAX_SEO_DESCRIPTION_LENGTH}
                  value={seoDescription}
                  onChange={(event) => setSeoDescription(event.target.value)}
                  aria-describedby="page-seo-description-count"
                  className={textarea}
                />
                <p id="page-seo-description-count" className="text-xs text-muted-foreground">
                  {seoDescription.length} caractères sur {RECOMMENDED_SEO_DESCRIPTION_LENGTH}{' '}
                  recommandés.
                </p>
              </div>

              <div className="grid gap-2">
                <span className="text-sm font-medium">Image de partage</span>
                <input type="hidden" name="seoImageId" value={seoImage?.id ?? ''} />
                {seoImage ? (
                  <div className="flex items-center gap-3">
                    <img
                      src={seoImage.src}
                      alt=""
                      width={96}
                      height={72}
                      className="aspect-4/3 w-24 rounded-md bg-muted object-cover"
                    />
                    <span className="text-sm">{seoImage.altText}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSeoImage(null);
                        setFieldsDirty(true);
                      }}
                    >
                      Retirer l’image
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Aucune image choisie.</p>
                )}
                <div>
                  <ImagePicker
                    publicOnly
                    label={seoImage ? 'Changer l’image' : 'Choisir une image'}
                    blockMinRole="public"
                    takenIds={[]}
                    room={1}
                    onPick={(images) => {
                      setSeoImage(images[0] ?? null);
                      setFieldsDirty(true);
                    }}
                  />
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </Callout>

      <section className="grid gap-4" aria-labelledby="page-content" data-layout-editor>
        <h2 id="page-content" className="text-xl font-semibold">
          Contenu
        </h2>
        <LayoutEditor
          layout={layout}
          actor={actor}
          subject={{ scopeId: layoutScopeId }}
          onDirtyChange={onLayoutDirty}
        />
      </section>

      <div>
        <Button type="submit" disabled={saving}>
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
      </div>

      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Quitter sans enregistrer ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les modifications de cette page seront perdues.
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
  );
}
