# Posts

Reference for the posts module (plan 009): chronological articles with categories and tags, the public blog at `/blog`, an RSS feed and a sitemap. The domain code is in `packages/core/src/posts/`, the screens in `apps/pwa/app/features/posts/`. A post carries a layout of blocks ([layouts.md](layouts.md)), reuses the publication rule and the slug rule of the pages ([pages.md](pages.md)), and can use a public image from the library as its share image ([media-routes.md](media-routes.md)).

## Data model

Tables `posts`, `categories`, `tags`, `post_categories` and `post_tags` (`packages/db/src/schema/posts.ts`, migration `0013_posts.sql`).

| Column                                           | Meaning                                                                                                                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `layout_id`                                | Every post owns a layout of content type `post` (`restrict`: delete the post first, then its layout).                                                                     |
| `slug`                                           | Unique across all posts, lowercase letters, digits and single hyphens (`validateSlug`, the rule of the pages, with no reserved top-level name).                           |
| `title`                                          | At most 120 characters.                                                                                                                                                   |
| `excerpt`                                        | Optional, at most 300 characters. When empty, the feed shows a preview derived from the layout, which is never stored.                                                    |
| `publication_status`                             | `draft`, `published` or `withdrawn`.                                                                                                                                      |
| `publication_start_date`, `publication_end_date` | `timestamptz`. The end must be after the start. A published post must have a start date (check constraint), because it is the publication date and the order of the feed. |
| `post_scopes`                                    | The scopes of the post (link table, none means no scope). A scope in use cannot be deleted (`restrict`).                                                                  |
| `min_role`                                       | Never null, `public` by default: a post has no parent to inherit from.                                                                                                    |
| `seo_title`, `seo_description`, `seo_image_id`   | At most 70 and 200 characters (60 and 160 recommended); the image must be public, and an image used this way cannot be deleted or restricted.                             |
| `version`                                        | Optimistic concurrency, beside the layout version.                                                                                                                        |
| `created_by`, `created_at`, `updated_at`         | `created_by` lets an editor delete their own draft.                                                                                                                       |

`categories` and `tags` have the same columns (`slug`, `label`), each unique, the label whatever its case (`lower(label)`). `post_categories` and `post_tags` link them. Deleting a post removes its links; deleting a tag removes it from its posts; a category that a post uses cannot be deleted (`restrict`).

A post may carry up to 3 categories and 10 tags (`MAX_CATEGORIES_PER_POST`, `MAX_TAGS_PER_POST`). The `notify_subscribers` column is added by the push plan (012).

## Publication and visibility

- Publication is the rule of the pages: `isPubliclyVisible(post, now)`. An expired post keeps its status and is hidden. The list shows the derived states « Programmé » and « Expiré » beside « Brouillon », « Publié » and « Retiré » (masculine forms, `PublicationBadge` with `masculine`).
- A reader needs the role of the post on its scope (`canViewPost`): the global role, or the role held on the scope of the post, whichever is higher. A visitor holds `public`, an account at least `viewer`.
- Someone who can edit the post reads it on its public address even when it is not public, with a banner « Brouillon » or « Non publié ». Everyone else gets a `404`: a post that is not public never shows that it exists, and a post above the reader's rank is `login_required` for a visitor and `forbidden` for a signed-in person, only when it is otherwise public.
- The feed, the RSS feed and the sitemap use one SQL condition, `visibleTo(viewer, now)`, which expresses the same rule as `canViewPost` and `isPubliclyVisible`. The feed tests in `posts.server.test.ts` cover scoped viewers, but no test compares the SQL with `canViewPost` over every combination (see the backlog).

## Rights

| Action                          | Who                                                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create and edit a post          | `editor` on the scope of the post. A post with no scope needs a global role, so a scoped person must pick one of their own scopes.                                  |
| Change the status and the dates | `manager` on the post. Others see the fields disabled, and the server refuses a change.                                                                             |
| Delete a post                   | `manager` on the post, or an `editor` for their own draft.                                                                                                          |
| Change the scope                | `manager` on the post, adding or removing only scopes they hold as a manager (the others stay). No scope needs a global `manager`, since it can widen the audience. |
| Set `minRole`                   | Up to the person's own role on the post, and the restriction in force must not be above that role either.                                                           |
| Manage categories and tags      | A global `manager` or `admin` (`canManageTaxonomy`), like the menus.                                                                                                |

The rules are pure functions in `rules.ts` (`canCreatePost`, `canEditPost`, `canPublishPost`, `canDeletePost`, `canDeleteOwnDraft`, `canChangePostScope`, `canSetPostMinRole`, `canChangePostMinRole`, `canViewPost`, `canManageTaxonomy`); mutations enforce them again and screens only offer what they allow. A refusal is `PostError('forbidden', reason)` with the reason `insufficient_role`, `out_of_scope`, `above_own_rank` or `not_own_draft`.

## Core API

Every function takes the database (or a transaction) first and the actor second, except the public reads, which take the viewer (null for a visitor).

Queries (`queries.server.ts`):

- `listPostsForAdmin(db, actor, { query, status, categoryId, page })`: the posts the actor can edit, most recent first, 20 per page, with the flags the list needs (`canPublish`, `canDelete`). Posts they cannot edit are left out of the list and of the total.
- `getNewPostChoices(db, actor)`, `getPostForEditing(db, actor, postId)`: what the form needs (categories, tags, scope options, `canBeUnscoped`, `canPublish`, and for an existing post its values, `version` and `canDelete`). `getPostForEditing` gives null for an unknown id and `PostError('forbidden')` when the actor cannot edit it.
- `listCategories(db, options)`, `listTags(db, options)`: the vocabulary with the number of posts, searchable and paged (`getTaxonomyEntry` for one).
- `listPublicPosts(db, storage, viewer, now, { categorySlug, tagSlug, page })`: the feed, 10 posts per page (`FEED_PAGE_SIZE`), newest first, then by id. Both filters must match when both are given. A page after the last is bounded to the last. A filter that names nothing gives an empty feed marked `filterUnknown`, which the route answers with `404`. The result also holds the categories and tags that have a post the viewer may see, for the filter bar.
- `getPostForViewer(db, storage, viewer, slug, now)`: the public read, see below.
- `listFeedPosts(db, now, limit = 20)` and `listSitemapEntries(db, now)`: public content only, whoever asks.

Mutations (`mutations.server.ts`):

- `createPost(db, actor, input, layoutInput?)` creates the post, its layout and its links in one transaction. `updatePost(db, actor, postId, input, layoutInput?)` saves them together, locks the post row, and refuses with `conflict` when `expectedVersion` (post) or the layout's `expectedVersion` is not the one that was loaded: nothing is half written. `deletePost` deletes the post and its layout.
- `createCategory`, `updateCategory`, `deleteCategory` and the same for tags. Deleting a category that posts use is refused with `TaxonomyError('in_use', postCount)`; deleting a tag returns `{ removedFromPosts }`.
- Deleting a scope counts its posts, and the media library counts the posts that use an image as their share image, so both refusals name what blocks them.

Input is read by `parsePostInput` and `parseUpdatePostInput` (`schemas.ts`); anything that does not match is `PostError('invalid_input')`. The excerpt helpers are in `excerpt.ts`.

### Errors

`PostError(code, reason?)` and `TaxonomyError(code, postCount?)`. The web app maps each code to a French sentence and a status (`post-errors.ts`).

| Code                                   | Status | Meaning                                                                |
| -------------------------------------- | ------ | ---------------------------------------------------------------------- |
| `not_found`                            | `404`  | The post does not exist.                                               |
| `forbidden`                            | `403`  | A rule refused; `reason` says which.                                   |
| `conflict`                             | `409`  | Someone saved the post since it was loaded.                            |
| `slug_taken`                           | `422`  | Another post uses this slug.                                           |
| `invalid_slug`                         | `422`  | Not lowercase letters, digits and single hyphens, or too long.         |
| `invalid_publication_dates`            | `422`  | The end is not after the start, or a published post has no start date. |
| `seo_image_not_public`                 | `422`  | The share image does not exist or is not public.                       |
| `invalid_category`, `invalid_tag`      | `422`  | A category or a tag does not exist.                                    |
| `too_many_categories`, `too_many_tags` | `422`  | More than 3 categories or 10 tags.                                     |
| `invalid_input`                        | `422`  | A field does not match its schema.                                     |

For taxonomy: `in_use` is `409`, `forbidden` `403`, `not_found` `404`, and `slug_taken`, `label_taken` and `invalid_input` `422`.

## Excerpt

The feed and the SEO description show the excerpt when there is one, else a preview: the first 160 characters of the first Markdown block that is `public` and has text, without the markdown and cut at a word. A block above `public` is never used, so the preview is the same for everyone and cannot leak restricted text. The form shows that preview as the placeholder of an empty excerpt field.

## Public answers

`getPostForViewer` answers one of:

| Kind             | Route answer                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| `post`           | The post, with the blocks the viewer's role allows, the SEO data, `unpublished`, `canEdit` and `restricted`.   |
| `login_required` | A visitor on a post that needs an account: redirect to `/auth/connexion?redirectTo=…`, which brings them back. |
| `forbidden`      | `403`, the root error page shows « Accès refusé ».                                                             |
| `not_found`      | `404`.                                                                                                         |

A post that is `restricted` (not published, or above `public`) answers `Cache-Control: private, no-store` and `robots: noindex`. The feed of a signed-in person is also private, since it can list posts a visitor cannot see; only the feed of a visitor may be cached. The route code is in `apps/pwa/app/features/posts/public-post.server.ts`.

## Public blog

- `/blog` (`_public.blog._index.tsx`, `blog-feed.tsx`): the post cards (image, title, date `DD/MM/YYYY`, categories, tags and summary), a filter bar of links that keep the other filter, and the shared `Pagination`. The filters and the page are search parameters, for example `/blog?categorie=communiques&etiquette=u13&page=2`. A page or a filter that is not a positive integer or a known slug falls back to the first page, or is a `404` for an unknown slug.
- `/blog/:slug` (`_public.blog.$slug.tsx`, `post-view.tsx`): the title, the date, the categories and tags as links to the feed, and the layout. An editor gets a « Modifier cet article » link.
- `meta` (`post-seo.ts`): the SEO title, else the title, then `–` and the site title; the description; `og:type` `article`, `og:title`, `og:description`, `og:image` and `article:published_time`; `twitter:card` is `summary_large_image` with an image and `summary` without. The feed has its own title, with the filters in use.
- `blog` is a reserved page slug, and a test checks that it is still a route.

## RSS feed and sitemap

Resource routes `rss[.]xml.ts` and `sitemap[.]xml.ts`, with the builders in `features/posts/feeds.ts`. Both answer UTF-8 with `Cache-Control: public, max-age=300`, show public content only whoever asks, and build absolute links on the origin of the request.

- `/rss.xml`: RSS 2.0, the 20 newest public posts (`RSS_POST_LIMIT`). Each item has a title, a link, a `guid` (the link), a `pubDate` (RFC 822), the summary as the description, and one `category` per category and per tag. The channel title is the site title. Every text is escaped by `escapeXml`, which also drops the characters that XML forbids, so a title with `&`, `<` or `]]>` stays valid. The public layout links to it with `<link rel="alternate" type="application/rss+xml">`.
- `/sitemap.xml`: the home page, the public pages, `/blog` and the public posts, with `lastmod` for pages and posts.

## Menus

A menu item can point to a post (`target_type = 'post'`, `post_id`), stored by id like a page, and to the built-in route `blog`. See [menus.md](menus.md).

## Administration

- **Contenus › Articles** (`/admin/articles`, from `editor`): the list with search, state and category filters and pagination (the search and filters are kept in the address), a form to create (`/admin/articles/nouveau`) and edit (`/admin/articles/:id`) a post with its layout, and deletion with a confirmation. A new post starts as a draft with the start date set to now, so publishing it needs nothing more than the state. Changing the address of a published post shows a warning, since the old address is not redirected.
- **Contenus › Catégories et étiquettes** (`/admin/categories`, global `manager` and `admin`): two tables with name, address, number of posts and actions, a dialog to add or edit one (the address follows the name until it is edited), and a confirmation to delete. A category in use cannot be deleted, and the dialog says how many posts use it; deleting a tag removes it from its posts.

## Demo seed

`packages/seed` exports and imports `categories.json`, `tags.json` and `posts.json` with the Markdown of each post under `content/blog/<slug>/`. Keys are natural: posts, categories and tags by slug, scopes by name and images by file name. The demo has 8 posts: one of each status, one scheduled, one expired, one restricted to members and one on a scope. The menus file can target a post by slug and the route `blog`.

## For the push plan

The `notify_subscribers` column and the sending belong to plan 012. A post becomes public when it is `published` and its start date has come: the push job must use `visibleTo` (or `isPubliclyVisible` and `canViewPost`) so that the notification only goes to people who may read the post.
