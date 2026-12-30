# Layouts

Reference for the Layouts module (plan 007). A layout is an ordered list of blocks that a page or a post carries. There is no route and no admin screen for layouts: a layout is edited and shown only inside the content that carries it, which embeds `LayoutEditor` and `LayoutView`.

Everything below is in `packages/core/src/layouts/` (server and rules) and `apps/pwa/app/features/layouts/` (screens), unless said otherwise.

## Data model

| Table                 | What it holds                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layouts`             | One row per layout: `content_type` (`page` or `post`), `version` (goes up by one with every save), `created_by`.                                              |
| `layout_blocks`       | The blocks of a layout: `type`, `position`, `min_role` (default `public`), `data` (JSONB, shaped by the block type).                                          |
| `layout_block_images` | The images a block uses, kept in step with the block's data by `saveLayout`. Its foreign key to `images` is `restrict`: an image in use cannot be deleted.    |
| `layout_block_types`  | The rules that say which block types may be added to a content type (see "Block type rules"). The migrations insert the built-in types for `page` and `post`. |

The schema is in `packages/db/src/schema/layouts.ts` and in `database-diagram.mermaid`.

## Block types

A block type is a `BlockDefinition` in the registry of core (`registry.ts`): `type`, `label`, `dataSchema` (Zod), `initialData()`, `imageIds(data)` (the images the block uses) and an optional `resolve(data, context)` that turns the stored data into what a viewer receives.

| Type        | Stored data                  | What a viewer receives                                                                                                                                                  |
| ----------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `markdown`  | `{ markdown: string }`       | The same. At most 20 000 characters. Sanitized when rendered (see "Markdown").                                                                                          |
| `separator` | `{}`                         | The same.                                                                                                                                                               |
| `gallery`   | `{ imageIds: string[] }`     | `{ images: ViewImage[] }`: the images the viewer may see, in order. At most 24, each once.                                                                              |
| `play`      | `{ playId: string \| null }` | `{ play: { id, title, document } \| null }`: the play when it is published and the viewer may see it, otherwise `null` (nothing is rendered). See [plays.md](plays.md). |

Limits are in `constants.ts`: 50 blocks per layout, 20 000 characters of markdown, 24 images per gallery.

## Rules

The rules are pure functions in `rules.ts`. A person's role is the one they hold on the effective scope of the carrying content (`LayoutSubject = { scopeIds: string[] }`; with no scope only global assignments count).

- `canEditLayout(actor, subject)`: `editor` or above on the scope. Denial reasons: `insufficient_role`, `out_of_scope`, `above_own_rank`.
- `selectableMinRoles(actor, subject)` and `canSetBlockMinRole`: a block can be restricted up to the person's own role, never above, so nobody locks themselves out.
- `allowedBlockTypes(rules, actor, subject)`: see below.
- `isBlockLocked(actor, subject, block)` and `canViewBlock(viewer, subject, block)`: a block above the person's role is locked for editors and hidden from viewers.
- `imageFitsBlock(image, blockMinRole)`: an image may be used by a block when `atLeast(block.minRole, image.minRole)`, so everyone who sees the block sees the image.

### Block type rules

A row of `layout_block_types` is a rule saying that a block type may be added to a content type, optionally only on content in one scope (`scope_id`) and optionally only for people whose role on the content is at least `min_role_to_add`. Rules only add: a type may be added when at least one rule matches, and none can take a type away from another. A type that no rule matches keeps rendering in the blocks that already use it and stays editable; only new blocks of that type are refused (`block_type_disabled`).

A scope used by a rule cannot be deleted (`deleteScope` counts them as `blockTypeRules`).

Only a global `admin` reads and changes the rules (`canManageBlockTypeRules(actor)`):

- `listBlockTypeRules(db, actor, registry?)` lists every rule with the label of its type, `registered` (false when the type is no longer in the registry) and the label of its scope (`scopeLabel`);
- `createBlockTypeRule(db, actor, { contentType, blockType, scopeId, minRoleToAdd }, registry?)` adds one. The type must be registered, the scope must exist and the role, when given, must be `editor`, `manager` or `admin`, otherwise `invalid_rule`; the same rule twice is `duplicate_rule`;
- `deleteBlockTypeRule(db, actor, ruleId)` deletes one (`not_found` for an unknown id). Existing blocks of that type are untouched.

The screen is `/admin/types-de-blocs` (see [pages.md](pages.md)).

### Locked blocks

An editor whose role is below a block's `minRole`, or a block of a type that is not registered, gets a placeholder `{ id, type, minRole, locked: true }` with no data. The editor can move it, not edit or remove it, and the server keeps its stored content.

## Reading

```ts
getLayoutForEditing(db, actor, layoutId, subject, registry?): Promise<EditableLayout | null>
getLayoutForViewer(db, storage, viewer, layoutId, subject, registry?): Promise<ViewBlock[] | null>
```

`EditableLayout` is `{ id, contentType, version, blocks: (StoredBlock | LockedBlock)[], allowedTypes }`. `getLayoutForViewer` never returns a block the viewer may not see, and a gallery only holds the images the viewer may see (an image that was deleted or restricted since is dropped).

## Writing

```ts
createLayout(db: Executor, actor, subject, contentType, registry?): Promise<EditableLayout>
saveLayout(db: Transactional, actor, layoutId, subject, input: SaveLayoutInput, registry?): Promise<EditableLayout>
deleteLayout(db: Executor, actor, layoutId, subject): Promise<void>
```

`Executor` and `Transactional` accept a database or a transaction, so a page or a post can create, save and delete its layout inside its own transaction.

### The save protocol

`SaveLayoutInput` is `{ expectedVersion: number, blocks: SaveBlock[] }`, where a `SaveBlock` is `{ id, type, minRole, data }` or, for a locked block, `{ id, locked: true }`. The whole layout is saved at once, in one transaction, with the layout row locked:

1. the actor may edit the layout, and `expectedVersion` is the stored version (otherwise `conflict`, and nothing changes);
2. at most 50 blocks, with distinct ids that no other layout uses;
3. each block has a registered type the actor may add (a block that already had that type is exempt), valid data and a `minRole` at or below the actor's;
4. each image of a gallery exists, may be viewed by the actor and fits the block;
5. a locked block is sent back as a `locked` entry and none is left out; locked blocks keep their stored content.

Then the blocks are written (positions follow the array), the image links are replaced for the blocks that changed, and the version goes up by one. The result is the new `EditableLayout`.

### Errors

`LayoutError(code, reason?)` (`errors.ts`). The code is stable; the web app maps it to a French sentence (`layout-errors.ts`). A host should answer with the status below.

| Code                  | Status | Meaning                                                                                     |
| --------------------- | ------ | ------------------------------------------------------------------------------------------- |
| `not_found`           | `404`  | The layout does not exist.                                                                  |
| `forbidden`           | `403`  | A rule refused; `reason` is `insufficient_role`, `out_of_scope` or `above_own_rank`.        |
| `conflict`            | `409`  | Someone saved since the editor loaded the layout. Reload to see their changes.              |
| `locked_block`        | `403`  | A locked block was changed, removed or left out.                                            |
| `unknown_block_type`  | `400`  | A block has a type that is not registered.                                                  |
| `block_type_disabled` | `400`  | No rule lets the actor add this type here.                                                  |
| `invalid_block_data`  | `400`  | A block's data, or the payload of the save, does not match its schema (also too long).      |
| `too_many_blocks`     | `400`  | More than 50 blocks.                                                                        |
| `duplicate_block_id`  | `400`  | Two blocks share an id.                                                                     |
| `image_not_allowed`   | `400`  | An image does not exist, cannot be viewed by the actor, or is too restricted for the block. |
| `duplicate_rule`      | `409`  | A block type rule with the same content type, block type, scope and role already exists.    |
| `invalid_rule`        | `400`  | A block type rule names an unregistered type, an unknown scope or a role that cannot edit.  |

## Images

- A saved layout links each block to the images it uses (`layout_block_images`). `imageUsage(db, imageIds)` in `packages/core/src/media/usage.server.ts` reads it for the media module (the number of blocks, the lowest block role, the number of public blocks), so media never imports layouts.
- `deleteImage` refuses an image in use (`MediaError('in_use')`, with the number of blocks). `updateImage` refuses a `minRole` above the lowest block that uses the image (`used_by_lower_block`). Both answer `409`. See [media-routes.md](media-routes.md).
- The media library shows "Utilisée dans N blocs", and a warning for a public image that only restricted blocks use: the image stays reachable at its direct address.
- An image of a gallery must have no scope or share at least one scope with the content that carries the layout (`imageUsableIn`); otherwise the save is refused with `image_out_of_scope`.

## Markdown

A markdown block is untrusted. `MarkdownView` drops raw HTML (`skipHtml`), sanitizes the output (`rehype-sanitize`), removes unsafe addresses such as `javascript:` links, gives links `rel="noopener noreferrer"` and renders no `img`: a remote image would be a tracking pixel for every visitor. Editors use the gallery, which goes through the library and its access rules. The editor is a text field that stores plain markdown; its preview is the preview mode of the block card (see "Preview and edit modes").

## Preview and edit modes

Each block card has two modes, switched by the pencil / eye button of its header. Every block opens in **preview**, which shows the block as a visitor sees it (`blockUi[type].Preview`); a block just added opens in **edit**, which shows its editor. The mode lives in `LayoutEditor` (a set of block ids in edit mode); it is not part of the editor state, is never saved and does not mark the form as changed, so switching it never changes the posted `layout` field. A new version of the layout from the host puts every block back in preview. A locked block has neither mode.

Blocks are added with round « + » buttons (`AddBlockMenu`) that open a list of the allowed block types: one before the first block, one between each pair of blocks and one after the last. The ones between blocks show only while the pointer is over the thin strip between the blocks (or the keyboard focus is in it, and always on a touch screen); the one at the end is always shown, and an empty layout shows only that one. A block takes the place of the button that added it (`add` takes an `index`), and opens in its editor.

The audience of a block ("Visible par") is an icon button (`BlockVisibility`) showing the icon of its minimum role, which opens a menu of the roles the person may choose.

## Embedding in a page or a post

The editor is a field of the host form, not a screen. The page form (`apps/pwa/app/features/pages/page-form.tsx`, routes `admin.pages.nouvelle.tsx` and `admin.pages.$id.tsx`) is the reference, and the post form (`apps/pwa/app/features/posts/post-form.tsx`, routes `admin.articles.nouveau.tsx` and `admin.articles.$id.tsx`) embeds the editor the same way, with the scope of the post as the scope of the layout.

```tsx
// Loader: what the editor needs. The scope is the effective scope of the page when it was loaded.
const layout = await getLayoutForEditing(db, actor, page.layoutId, {
  scopeIds: effective.scopeIds,
});
// For a new page: getNewLayoutForEditing(db, actor, 'page', { scopeIds }).

// View: a hidden input named `layout` holds the JSON to save. There is no save button of its own:
// the page form has one, and it posts the page fields and the layout together.
<Form method="post" onChange={track}>
  {/* the page fields */}
  <LayoutEditor
    layout={layout}
    actor={actor}
    subject={{ scopeIds: layoutScopeIds }}
    errorCode={actionData?.layoutError?.code}
    errorReason={actionData?.layoutError?.reason}
    onDirtyChange={setLayoutDirty} // to guard against leaving with unsaved changes (useBlocker)
  />
  <button type="submit">Enregistrer</button>
</Form>;

// Action: parse, then save the page and its layout in the same transaction.
const { input, layout } = parsePageForm(await request.formData());
await updatePage(db, actor, params.id, input, layout); // createPage(db, actor, input, layout) for a new page
```

`updatePage` and `createPage` open the transaction and pass it to `saveLayout` and `createLayout`, which accept a transaction as their executor, so a conflict or a refusal on either the page or the layout leaves everything unchanged. Render the form with `key={version}` so that a new version starts it over from what was saved.

- `parseSaveLayoutInput(raw)` (`schemas.ts`) enforces a size limit (2 MiB) and the shape of the payload; it throws `LayoutError('invalid_block_data')`.
- `subject.scopeId` is the effective scope of the content, the same value the content uses for its own access checks.
- When the host loads the layout again after a save, the new version resets the editor and `onDirtyChange(false)` follows. After a `conflict` the host shows the message through `errorCode` and keeps the user's edits on screen until they reload.
- A form that creates its content has no layout yet: `getNewLayoutForEditing(db, actor, 'page' | 'post', { scopeId })` returns an empty `EditableLayout` (empty `id`, version 1, the types the actor may add), and the create function makes the real layout when the form is saved.
- To show a layout, call `getLayoutForViewer(db, storage, viewer, layoutId, { scopeId })` and give the result to `<LayoutView blocks={blocks} />`.
- A new piece of content creates its layout with `createLayout(tx, actor, { scopeId }, 'page' | 'post')` in the transaction that creates the content, and stores its id.

## Adding a block type

1. **Core definition.** Write a `BlockDefinition` (data schema, `initialData`, `imageIds`, an optional `resolve`) and register it at startup with `blockRegistry.register(...)`.
2. **Enable it.** A migration inserts a row in `layout_block_types` for each content type that may use it, with the scope and the role needed to add it if any. An admin can then change the rules in `/admin/types-de-blocs`.
3. **Web.** Add an entry to `blockUi` in `block-ui.ts`: `label`, an `icon` (a `lucide-react` icon, shown by `BlockTypeLabel` in the card header, the add menu and the block types screen), `initialData()`, a `View`, a `Preview` and an `Editor` (`BlockEditorProps` is `{ data, onChange, blockMinRole, actor, disabled? }`). `Preview` renders the block from the data the editor holds: reuse `View` when the stored data is what the view needs (text, separator), otherwise build the view's data from the ids (gallery) or read it from the server (play, through `/admin/systemes/apercu/:id`, which applies the access rules of the public block). Show a `PreviewEmpty` when `View` would render nothing.
4. **Parity.** `layout-view.test.tsx` fails when `blockUi` and the registry list different types, labels or initial data.
5. **Story.** Add a view story and an edit story next to the component (`make storybook`).

## Storybook

`make storybook` shows every block in its view and edit states, the block type icons, the audience button, `LayoutView`, and `LayoutEditor` with a locked block and with a conflict. See the README.
