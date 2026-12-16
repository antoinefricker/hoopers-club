import type { Actor, Role } from '@hoopers-club/core/access/types';
import type { LayoutErrorCode } from '@hoopers-club/core/layouts/errors';
import type { LayoutDenialReason } from '@hoopers-club/core/layouts/rules';
import type { EditableLayout } from '@hoopers-club/core/layouts/types';
import { MAX_SLUG_LENGTH } from '@hoopers-club/core/pages/rules';
import {
  MAX_SEO_DESCRIPTION_LENGTH,
  MAX_SEO_TITLE_LENGTH,
  MAX_TITLE_LENGTH,
  RECOMMENDED_SEO_DESCRIPTION_LENGTH,
  RECOMMENDED_SEO_TITLE_LENGTH,
} from '@hoopers-club/core/pages/schemas';
import type { PublicationStatus } from '@hoopers-club/core/pages/types';
import { MAX_CATEGORIES_PER_POST, MAX_TAGS_PER_POST } from '@hoopers-club/core/posts/rules';
import { MAX_EXCERPT_LENGTH } from '@hoopers-club/core/posts/schemas';
import type { ScopeOption, TaxonomyItem } from '@hoopers-club/core/posts/types';
import { ChevronLeft } from 'lucide-react';
import { type FormEvent, type ReactElement, useCallback, useState } from 'react';
import { Form, Link, useBlocker, useNavigation } from 'react-router';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '~/components/ui/alert-dialog';
import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '~/components/ui/tabs';
import { useActionToast } from '~/hooks/use-action-toast';
import { useFlashToast } from '~/hooks/use-flash-toast';

import { ROLE_LABELS } from '../access/roles';
import { ImagePicker, type PickedImage } from '../layouts/image-picker';
import { LayoutEditor } from '../layouts/layout-editor';
import { type PublicationState, suggestSlug } from '../pages/publication';
import { PublicationBadge } from '../pages/publication-badge';

/** The fields of the form, as the strings the inputs hold. */
export type PostFormValues = {
  title: string;
  slug: string;
  excerpt: string;
  publicationStatus: PublicationStatus;
  /** `YYYY-MM-DDTHH:mm` in Paris time, or empty. */
  publicationStartDate: string;
  publicationEndDate: string;
  /** `none` or a scope id. */
  scope: string;
  minRole: string;
  categoryIds: string[];
  tagIds: string[];
  seoTitle: string;
  seoDescription: string;
  seoImage: PickedImage | null;
  /** The version of the post when it was loaded; 1 for a new post. */
  version: number;
};

/** What an action answers: a message, and the layout error the editor shows above the blocks. */
export type PostFormResult =
  | {
      ok: boolean;
      message: string;
      layoutError?: { code: LayoutErrorCode; reason?: LayoutDenialReason };
    }
  | undefined;

type PostFormProps = {
  mode: 'create' | 'edit';
  values: PostFormValues;
  layout: EditableLayout;
  actor: Actor;
  /** The scope the layout is checked against: the scope of the post when it was loaded. */
  layoutScopeId: string | null;
  categoryOptions: TaxonomyItem[];
  tagOptions: TaxonomyItem[];
  /** The scopes the person may choose, and whether "no scope" is one of the choices. */
  scopeOptions: ScopeOption[];
  canBeUnscoped: boolean;
  /** Whether the person may change the scope of a post that exists (a manager). */
  canChangeScope: boolean;
  /** The roles the person may restrict the post to. */
  roles: Role[];
  /** Whether the person may change the status and the dates (a manager). */
  canPublish: boolean;
  /** The state of the post as saved, shown beside the publication tab; a new post is a draft. */
  publicationState?: PublicationState;
  /** Whether the person may delete the post. */
  canDelete?: boolean;
  /** The preview of the first public text, shown as the placeholder of an empty excerpt. */
  derivedExcerpt: string | null;
  /** The public address, for the link to the post. */
  publicPath?: string;
  /** A confirmation to show above the form, like "L'article a été créé.". */
  notice?: string;
  result: PostFormResult;
};

const STATUS_OPTIONS: { value: PublicationStatus; label: string }[] = [
  { value: 'draft', label: 'Brouillon' },
  { value: 'published', label: 'Publié' },
  { value: 'withdrawn', label: 'Retiré' },
];

type PostTab = 'post' | 'publication' | 'seo';

const TABS: { value: PostTab; label: string }[] = [
  { value: 'post', label: 'Article' },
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

type ChoicesProps = {
  legend: string;
  name: string;
  options: TaxonomyItem[];
  selected: string[];
  max: number;
  onChange(next: string[]): void;
};

/** A list of checkboxes with a cap: once the cap is reached, the others are disabled. */
function Choices({ legend, name, options, selected, max, onChange }: ChoicesProps): ReactElement {
  const full = selected.length >= max;
  return (
    <fieldset className="grid content-start gap-2">
      <legend className="text-sm font-medium">{legend}</legend>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun choix pour le moment.</p>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {options.map((option) => {
            const checked = selected.includes(option.id);
            return (
              <label key={option.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name={name}
                  value={option.id}
                  checked={checked}
                  disabled={!checked && full}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, option.id]
                        : selected.filter((id) => id !== option.id),
                    )
                  }
                />
                {option.label}
              </label>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {selected.length} sur {max} au maximum.
      </p>
    </fieldset>
  );
}

/**
 * The post form: its fields, the SEO block and the layout editor, saved by one button. The layout
 * travels in the `layout` field, so a post and its blocks are saved together. Render it with
 * `key={values.version}`: a new version starts the form over from what was saved.
 */
export function PostForm({
  mode,
  values,
  layout,
  actor,
  layoutScopeId,
  categoryOptions,
  tagOptions,
  scopeOptions,
  canBeUnscoped,
  canChangeScope,
  roles,
  canPublish,
  publicationState = 'draft',
  canDelete = false,
  derivedExcerpt,
  publicPath,
  notice,
  result,
}: PostFormProps): ReactElement {
  useActionToast(result);
  useFlashToast(notice, 'creee');
  const navigation = useNavigation();
  const saving = navigation.state === 'submitting';

  // A post that exists opens with every panel closed; a new post starts on its required fields.
  const [tab, setTab] = useState<PostTab | ''>(mode === 'edit' ? '' : 'post');
  const [title, setTitle] = useState(values.title);
  const [slug, setSlug] = useState(values.slug);
  // A post that exists keeps its address when the title changes: only a new post follows it.
  const [slugTouched, setSlugTouched] = useState(mode === 'edit');
  const [excerpt, setExcerpt] = useState(values.excerpt);
  const [scope, setScope] = useState(values.scope);
  const [categoryIds, setCategoryIds] = useState(values.categoryIds);
  const [tagIds, setTagIds] = useState(values.tagIds);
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

  const addressWillChange =
    mode === 'edit' && values.publicationStatus === 'published' && slug !== values.slug;
  const scopeLocked = mode === 'edit' && !canChangeScope;

  // A field the browser refuses may sit in a hidden panel: open that panel so it can be reached.
  function revealInvalid(event: FormEvent<HTMLFormElement>) {
    const panel =
      event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-tab]') : null;
    if (panel?.dataset.tab) setTab(panel.dataset.tab as PostTab);
  }

  function track(event: FormEvent<HTMLFormElement>) {
    // The layout editor reports its own changes, and its inputs would mark the post too.
    if (event.target instanceof HTMLElement && event.target.closest('[data-layout-editor]')) return;
    setFieldsDirty(true);
  }

  const roleOptions: Role[] = roles.includes(values.minRole as Role)
    ? roles
    : [...roles, values.minRole as Role];
  const scopeLabel =
    scope === 'none'
      ? 'Aucun périmètre'
      : (scopeOptions.find((item) => item.id === scope)?.label ?? '');

  return (
    <div className="grid gap-6">
      <Form method="post" onChange={track} onInvalidCapture={revealInvalid} className="grid gap-6">
        <input type="hidden" name="intent" value="save" />
        <input type="hidden" name="expectedVersion" value={values.version} />

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button asChild variant="outline" size="icon-lg">
              <Link to="/admin/articles" aria-label="Retour à la liste" title="Retour à la liste">
                <ChevronLeft className="size-6" aria-hidden="true" />
              </Link>
            </Button>
            <h1 className="text-3xl font-bold">
              {mode === 'create' ? 'Nouvel article' : 'Modifier l’article'}
            </h1>
          </div>
          {publicPath !== undefined && (
            <Button asChild variant="outline">
              <Link to={publicPath}>Voir l’article</Link>
            </Button>
          )}
        </div>

        <Callout>
          <Tabs value={tab} onValueChange={(value) => setTab(value as PostTab)}>
            <TabsList variant="line" aria-label="Réglages de l’article">
              {TABS.map((item) => (
                <TabsTrigger key={item.value} value={item.value}>
                  {item.label}
                  {item.value === 'publication' && (
                    <PublicationBadge compact masculine state={publicationState} />
                  )}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="post" forceMount data-tab="post" className={tabContent}>
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="post-title">Titre</Label>
                  <Input
                    id="post-title"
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

                <div className="grid gap-2">
                  <Label htmlFor="post-slug">Adresse</Label>
                  <Input
                    id="post-slug"
                    name="slug"
                    required
                    maxLength={MAX_SLUG_LENGTH}
                    value={slug}
                    aria-describedby="post-slug-hint"
                    onChange={(event) => {
                      setSlugTouched(true);
                      setSlug(event.target.value);
                    }}
                  />
                  <p id="post-slug-hint" className="text-xs text-muted-foreground">
                    Lettres minuscules, chiffres et tirets. L’article est à l’adresse « /blog/
                    {slug || '…'} ».
                  </p>
                  {addressWillChange && (
                    <p role="status" className="text-sm text-destructive">
                      Changer l’adresse d’un article publié casse ses anciens liens.
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="post-excerpt">Extrait</Label>
                  <textarea
                    id="post-excerpt"
                    name="excerpt"
                    rows={3}
                    maxLength={MAX_EXCERPT_LENGTH}
                    value={excerpt}
                    placeholder={derivedExcerpt ?? 'Aucun texte public à afficher.'}
                    onChange={(event) => setExcerpt(event.target.value)}
                    aria-describedby="post-excerpt-count"
                    className={textarea}
                  />
                  <p id="post-excerpt-count" className="text-xs text-muted-foreground">
                    {excerpt.length} caractères sur {MAX_EXCERPT_LENGTH}. Laissé vide, le début du
                    premier texte public est utilisé.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Choices
                    legend="Catégories"
                    name="categoryIds"
                    options={categoryOptions}
                    selected={categoryIds}
                    max={MAX_CATEGORIES_PER_POST}
                    onChange={setCategoryIds}
                  />
                  <Choices
                    legend="Étiquettes"
                    name="tagIds"
                    options={tagOptions}
                    selected={tagIds}
                    max={MAX_TAGS_PER_POST}
                    onChange={setTagIds}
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
                    <Label htmlFor="post-status">État</Label>
                    <NativeSelect
                      id="post-status"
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
                    <Label htmlFor="post-scope">Périmètre</Label>
                    {scopeLocked ? (
                      <>
                        <NativeSelect id="post-scope" disabled className="w-full">
                          <option>{scopeLabel}</option>
                        </NativeSelect>
                        <input type="hidden" name="scope" value={scope} />
                        <p className="text-xs text-muted-foreground">
                          Seul un gestionnaire peut changer le périmètre d’un article.
                        </p>
                      </>
                    ) : (
                      <NativeSelect
                        id="post-scope"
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
                    <Label htmlFor="post-role">Visible par</Label>
                    <NativeSelect
                      id="post-role"
                      name="minRole"
                      defaultValue={values.minRole}
                      className="w-full"
                    >
                      {roleOptions.map((option) => (
                        <option key={option} value={option}>
                          {option === 'public' ? 'Public' : `${ROLE_LABELS[option]} et plus`}
                        </option>
                      ))}
                    </NativeSelect>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-12">
                  <div className="grid content-start gap-2 sm:col-span-2">
                    <Label htmlFor="post-start">Publier à partir du</Label>
                    <Input
                      id="post-start"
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
                    <Label htmlFor="post-end">Retirer à partir du</Label>
                    <Input
                      id="post-end"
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
                    Seul un gestionnaire peut publier ou retirer un article.
                  </p>
                )}
              </div>
            </TabsContent>

            <TabsContent value="seo" forceMount data-tab="seo" className={tabContent}>
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="post-seo-title">Titre pour les moteurs de recherche</Label>
                  <Input
                    id="post-seo-title"
                    name="seoTitle"
                    maxLength={MAX_SEO_TITLE_LENGTH}
                    value={seoTitle}
                    onChange={(event) => setSeoTitle(event.target.value)}
                    aria-describedby="post-seo-title-count"
                  />
                  <p id="post-seo-title-count" className="text-xs text-muted-foreground">
                    {seoTitle.length} caractères sur {RECOMMENDED_SEO_TITLE_LENGTH} recommandés. À
                    défaut, le titre de l’article est utilisé.
                  </p>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="post-seo-description">Description</Label>
                  <textarea
                    id="post-seo-description"
                    name="seoDescription"
                    rows={3}
                    maxLength={MAX_SEO_DESCRIPTION_LENGTH}
                    value={seoDescription}
                    onChange={(event) => setSeoDescription(event.target.value)}
                    aria-describedby="post-seo-description-count"
                    className={textarea}
                  />
                  <p id="post-seo-description-count" className="text-xs text-muted-foreground">
                    {seoDescription.length} caractères sur {RECOMMENDED_SEO_DESCRIPTION_LENGTH}{' '}
                    recommandés. À défaut, l’extrait est utilisé.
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

        <section className="grid gap-4" aria-labelledby="post-content" data-layout-editor>
          <h2 id="post-content" className="text-xl font-semibold">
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
                Les modifications de cet article seront perdues.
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

      {mode === 'edit' && canDelete && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="destructive" className="justify-self-start">
              Supprimer l’article
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <Form method="post">
              <input type="hidden" name="intent" value="delete" />
              <AlertDialogHeader>
                <AlertDialogTitle>Supprimer l’article « {values.title} » ?</AlertDialogTitle>
                <AlertDialogDescription>
                  Cette action est définitive : l’article et sa mise en page sont supprimés.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="mt-4">
                <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
                <AlertDialogAction asChild>
                  <Button type="submit" variant="destructive">
                    Supprimer l’article
                  </Button>
                </AlertDialogAction>
              </AlertDialogFooter>
            </Form>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
