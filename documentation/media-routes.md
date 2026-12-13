# Media routes

Everything that serves or manages images. The examples were run against the production build of the app with `make services-up` running (local ports: app on 5173 with `make dev`, object storage on 9004). Replace `$APP` with the address of the app, for example `http://localhost:5173`.

Contents: [Serving an image](#serving-an-image), [Managing the library](#managing-the-library), [Storage](#storage), [Using an image in another module](#using-an-image-in-another-module).

## Serving an image

```
GET /medias/:id/:variant
```

| Parameter | Values                                                                                        |
| --------- | --------------------------------------------------------------------------------------------- |
| `id`      | The UUID of the image.                                                                        |
| `variant` | `original` (the re-encoded upload), `320`, `800` or `1600` (the width in pixels, WebP files). |

The route is the one stable address of an image. Its answer depends on who asks, and a link keeps working when the image changes visibility. It never returns the bytes itself: it redirects to the object storage, so the app does not carry the traffic.

### Answers

Every answer has an empty body.

| Status | When                                                                                         | `Cache-Control`       | Other headers                                          |
| ------ | -------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------ |
| `302`  | The image is public (`minRole` is `public`). No session is read.                             | `public, max-age=300` | `Location`: the public bucket (the CDN in production). |
| `302`  | The image is restricted and the signed-in user's rank is high enough on the image's scope.   | `private, no-store`   | `Location`: a presigned URL, valid for 60 seconds.     |
| `401`  | The image is restricted and nobody is signed in.                                             | `no-store`            |                                                        |
| `403`  | The image is restricted and the signed-in user's rank is too low on the image's scope.       | `no-store`            |                                                        |
| `404`  | The id is not a UUID, the image does not exist, or the variant is not one of the four above. | `no-store`            |                                                        |

A refusal never reveals anything about the image: no redirect, no presigned URL, no size. `401` and `403` are only given for an image that exists, so the two answers tell a visitor "this id exists and is restricted", which is the price of using the standard statuses. Ids are random UUIDs and cannot be guessed.

The rank is the one of the access module: the highest role among the user's global assignments and their assignments on the image's scope, compared with the image's `minRole` (see "Access module" in [kickoff](kickoff.md)). An editor of scope A cannot read an `editor` image of scope B, and a global role counts everywhere.

The presigned URL lives 60 seconds: long enough for the browser to follow the redirect, short enough that a copied link is of no use. Do not cache the redirect.

### Examples

A public image, as a visitor:

```bash
curl -i $APP/medias/$PUBLIC_ID/800
```

```
HTTP/1.1 302 Found
cache-control: public, max-age=300
location: http://localhost:9004/hoopers-public/images/<id>/800.webp
```

The file behind it is immutable, since an image's bytes never change under their key:

```bash
curl -sI "http://localhost:9004/hoopers-public/images/$PUBLIC_ID/800.webp"
```

```
HTTP/1.1 200 OK
Cache-Control: public, max-age=31536000, immutable
Content-Type: image/webp
```

A restricted image, as a visitor (`401`), as a signed-in user whose rank is too low (`403`) and as an allowed user (`302` to a presigned URL, here followed with `-L`):

```bash
curl -i $APP/medias/$RESTRICTED_ID/800                  # 401, cache-control: no-store
curl -i -b viewer.jar $APP/medias/$EDITOR_ONLY_ID/800    # 403, cache-control: no-store
curl -i -b editor.jar $APP/medias/$RESTRICTED_ID/800     # 302, cache-control: private, no-store
curl -L -b editor.jar -o /dev/null -w '%{http_code} %{content_type}\n' \
  $APP/medias/$RESTRICTED_ID/800                          # 200 image/webp
```

Unknown id, malformed id and unknown variant:

```bash
curl -i $APP/medias/00000000-0000-4000-8000-000000000000/800   # 404
curl -i $APP/medias/not-an-id/800                              # 404
curl -i $APP/medias/$PUBLIC_ID/1200                            # 404
```

The cookie jars come from the sign-in endpoint of the authentication library:

```bash
curl -c editor.jar -H "Origin: $APP" -H 'Content-Type: application/json' \
  -d '{"email":"editor@hoopers-club.local","password":"hoopers-club"}' $APP/api/auth/sign-in/email
```

## Managing the library

```
GET  /admin/medias
POST /admin/medias
```

The page needs the `editor` role or above (global or on a scope). A visitor is redirected to `/auth/connexion?redirectTo=%2Fadmin%2Fmedias`, a signed-in user below `editor` gets the `403` access denied page.

### Listing

| Query parameter | Meaning                                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `q`             | Optional. Matches the file name or the alternative text, partially and whatever the case. Trimmed.                                                    |
| `page`          | Optional, 1-based, 24 images per page. Anything that is not a positive integer means the first page.                                                  |
| `minRole`       | Optional. Keeps the images whose minimum role is this one. Only the levels up to the highest role of the user count: anything else means every level. |
| `scope`         | Optional. `global` keeps the images with no scope, a scope id keeps the images of that scope. Anything else means every scope.                        |
| `visibleBy`     | Optional. Keeps the images that someone holding this role could view (the images of this level and below). Same levels as `minRole`.                  |

The list holds the images the user may view, newest first. For each image the page also says whether the user may edit it, change its visibility and delete it, and how many blocks of layouts use it (`usage.blocks`) and how many of those are public (`usage.publicBlocks`). The screen shows "Utilisée dans N blocs", and a warning for a public image that only restricted blocks use. The screen only offers what the rules allow, and every action checks the rules again.

### Actions

The form posts `multipart/form-data` (the upload) or an URL-encoded form (the rest). The field `intent` picks the action. A success answers `200` with `{ ok: true, intent, message }`, a failure answers the status below with `{ ok: false, message }`, the message being French and meant for the person.

| `intent` | Fields                                                                                          | Who                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `upload` | `file` (one image), `altText`, `minRole`, `scopeId` (`global`, empty or missing means no scope) | `editor` or above on the chosen scope. An editor may upload straight as `public`. A scoped editor must pick one of their scopes.                                          |
| `update` | `id`, and any of `altText`, `minRole`, `scopeId` (a field that is left out stays as it is)      | `editor` or above on the image's scope for the alternative text. `minRole` and `scopeId` need `manager` on the current scope and, when the scope changes, on the new one. |
| `delete` | `id`                                                                                            | A `manager` on the image's scope, or an `editor` for the images they uploaded themselves.                                                                                 |

An upload carries one file. The screen sends several files one request after the other, so a refused file does not lose the others.

### Limits

- 10 MB per file. A request announcing more than 10 MB plus 512 KB (room for the form fields) is refused with `413` before its body is read. A request that does not announce its length (chunked) is read as a stream and refused with `413` as soon as it passes the same limit, so a huge body never sits in memory. Core checks the exact size of the file.
- JPG, PNG and WebP, recognized from the bytes and never from the name or the declared type. A text file named `photo.jpg` is refused. SVG, GIF, animated images and PDF are refused.
- 40 megapixels at most, checked from the file header before anything is decoded.

An upload re-encodes the image: EXIF data (GPS included) is removed and the rotation is applied. The three variants always exist but never enlarge an image: for a 500 px wide upload, `800` and `1600` are 500 px wide, like the original.

### Errors

| Code                                                                                              | Status | Message (French)                                                                                                   |
| ------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------ |
| `in_use`                                                                                          | `409`  | The image is used in N blocks of layouts: remove it from them before deleting it.                                  |
| `used_by_lower_block`                                                                             | `409`  | N blocks that a lower role can see use the image: it cannot be restricted further.                                 |
| `used_by_site`                                                                                    | `409`  | The header of the site uses the image as its banner or logo: it must stay public.                                  |
| `forbidden`                                                                                       | `403`  | One of three messages, by reason: not enough rights, outside the scope, only the uploader or a manager may delete. |
| `not_found`                                                                                       | `404`  | The image no longer exists.                                                                                        |
| `too_large`                                                                                       | `413`  | The file is above 10 MB.                                                                                           |
| `unsupported_format`                                                                              | `415`  | Not a JPG, PNG or WebP image.                                                                                      |
| `storage_failed`                                                                                  | `502`  | The object storage does not answer: try again in a moment.                                                         |
| `empty`, `unreadable_image`, `too_many_pixels`, `alt_required`, `alt_too_long`, `scope_not_found` | `400`  | The file is empty, damaged, above 40 megapixels, or the alternative text or scope is wrong.                        |

An unknown `intent`, or an upload without a file, also answers `400`. Anything unexpected (the database is down) is not turned into a message: it is thrown again and shows the error page.

### Examples

```bash
# upload a public image as an editor
curl -b editor.jar -H "Origin: $APP" \
  -F intent=upload -F "file=@photo.png;type=image/png" \
  -F "altText=Le gymnase" -F minRole=public -F scopeId=global $APP/admin/medias   # 200

# a text file renamed photo.jpg
curl -b editor.jar -H "Origin: $APP" -F intent=upload -F "file=@texte.jpg;type=image/jpeg" \
  -F altText=x -F minRole=viewer -F scopeId=global $APP/admin/medias               # 415

# above the limit
curl -b editor.jar -H "Origin: $APP" -F intent=upload -F "file=@big.jpg;type=image/jpeg" \
  -F altText=x -F minRole=viewer -F scopeId=global $APP/admin/medias               # 413

# no file
curl -b editor.jar -H "Origin: $APP" -F intent=upload -F altText=x -F minRole=viewer \
  $APP/admin/medias                                                                # 400

# an editor cannot change who sees an image
curl -b editor.jar -H "Origin: $APP" -F intent=update -F id=$ID -F minRole=public \
  $APP/admin/medias                                                                # 403

# a manager restricts it to managers, then anyone below is refused on /medias/$ID/800
curl -b manager.jar -H "Origin: $APP" -F intent=update -F id=$ID -F minRole=manager \
  $APP/admin/medias                                                                # 200

# a manager deletes it
curl -b manager.jar -H "Origin: $APP" -F intent=delete -F id=$ID $APP/admin/medias # 200
```

## Storage

Two buckets, so that who may read an image is decided by where its files are:

| Bucket    | Holds                          | Read through                                                                              |
| --------- | ------------------------------ | ----------------------------------------------------------------------------------------- |
| `public`  | Images with `minRole` `public` | The CDN, anonymously. Objects carry `Cache-Control: public, max-age=31536000, immutable`. |
| `private` | Every other image              | Presigned URLs only, handed out by `GET /medias/:id/:variant` after the rank check.       |

Keys, the same in both buckets:

```
images/<id>/original.<jpg|png|webp>    the re-encoded upload, in its own type
images/<id>/320.webp
images/<id>/800.webp
images/<id>/1600.webp
```

The files of an image are written before its row, and removed with it. A failed upload removes the files it wrote; if that cleanup fails too, the failure is logged and orphan files may remain, never a row without files.

Changing `minRole` between `public` and anything else moves the four files from one bucket to the other, in an order that never leaves a restricted image readable in the public bucket:

- public to restricted: copy to the private bucket, update the row, delete from the public bucket; if that fails the public files are put back.
- restricted to public: copy to the public bucket, update the row, then delete from the private bucket. A failed cleanup is logged and leaves orphan files, never an unreadable image.

Leaving `public` does not purge the CDN: the public objects are cached for up to a year (`immutable`), so a link to the direct address of an image that was made restricted may keep working until the CDN evicts it. Treat publishing as hard to undo. A purge on leaving `public`, or a shorter CDN lifetime, belongs to the deployment plan (011).

Moving an image between two restricted levels, or between scopes, only updates the row. The row is locked during the move, so two changes cannot cross.

Settings are the `S3_*` variables of `.env.example`. `sharp` loads a native binary, so the production build imports it at runtime instead of bundling it (`ssr.external` in `apps/pwa/vite.config.ts`), and the app lists it as a dependency.

## Using an image in another module

Never build a URL by hand. `imageUrl` of `@hoopers-club/core/media/urls` gives the right address for an image:

```ts
import { imageUrl } from '@hoopers-club/core/media/urls';

const src = imageUrl(storage, image, '800'); // CDN address if public, /medias/:id/800 otherwise
```

- Pick the variant for the width displayed: `320` for thumbnails and cards, `800` for content, `1600` for full-width heroes, `original` only when the file itself is wanted.
- A public image gets the direct address of the public bucket, which skips the app. A restricted image gets `/medias/:id/:variant`, which checks the rank on each request.
- Always set the `alt` attribute from `image.altText`, and the `width` and `height` from the image to avoid layout shifts.

Seeing an image in the library is not a right to use it elsewhere. The modules that embed images must check `minRole` themselves (plans 007 to 009):

- a layout block can only use images whose `minRole` is at or below its own, so a public page never shows a restricted image. `saveLayout` links each block to its images, which is what makes `deleteImage` and `updateImage` refuse a change that would break a block (`imageUsage` in `usage.server.ts`);
- `seoImage` must be a public image, since crawlers and social networks are visitors. `createPage`, `updatePage`, `createPost` and `updatePost` refuse an image that is not public (`seo_image_not_public`), `updateImage` refuses to restrict an image that a page or a post uses (`used_by_page`, `used_by_post`) and `deleteImage` refuses to delete it (`in_use`, with the number of pages and of posts; `postSeoImageUsage` in `usage.server.ts` counts the posts);
- the banner and the logo of the site header must be public too, since every visitor sees them (plan 015). `updateSiteSettings` refuses an image that is not public (`header_image_not_public`), `updateImage` refuses to restrict an image that the header uses (`used_by_site`) and `deleteImage` refuses to delete it (`in_use`, with `site` set). `siteImageUsage` in `usage.server.ts` reads `site_settings`;
- the picker lists the images the author may view with `listImages`, which already applies the rank.
