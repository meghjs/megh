---
title: File Uploads
description: Receiving and storing uploaded files safely.
---

# File Uploads

Multipart support is an optional peer dependency:

```sh
npm i @fastify/multipart
```

Enable it on the app:

```ts [app.ts]
app.useMultipart({
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB per file
});
```

The options go to `@fastify/multipart`. Megh sets `attachFieldsToBody: true`
(which `@UploadFile` needs) and a **10 MB** per-file limit unless you pass your
own `limits`. The smaller of this limit and `FileStorage`'s `maxFileSize`
(50 MB, below) wins, so raise both to accept bigger files.

## Receiving a file

`@UploadFile('field')` injects one file and `@UploadFiles()` injects all of
them. Save them with the injected `FileStorage`:

```ts [controllers/files.controller.ts]
import { Controller, Post, UploadFile, MultipartFile, FileStorage } from '@meghjs/core';

@Controller('/files')
export class FilesController {
  constructor(private readonly storage: FileStorage) {}

  @Post('/avatar')
  async upload(@UploadFile('file') file: MultipartFile) {
    return this.storage.save(file, {
      to: 'avatars',
      allowedMimeTypes: ['image/*'],
    });
  }
}
```

`save` returns:

```json
{
  "filename": "3f9c0d0e-....png",
  "originalFilename": "me.png",
  "size": 48213,
  "path": "avatars/3f9c0d0e-....png",
  "uploadPath": "/uploads/avatars/3f9c0d0e-....png",
  "staticPath": "/static/avatars/3f9c0d0e-....png"
}
```

`path` is relative to `baseDir`: store it, and pass it to `download()` or
`remove()`. The other two are the same path with a prefix, for apps that serve
the folder under `/uploads/` or `/static/`. Megh doesn't serve it by itself.

## Safe defaults

`FileStorage` assumes uploads are untrusted:

| Default | Override |
|---------|----------|
| Saved under `<cwd>/storage/uploads`, which isn't served | `configure({ baseDir })` |
| Random UUID filename that keeps the extension | `saveAs: 'name.png'` or `preserveFilename: true` |
| Never overwrites an existing file | `overwrite: true` |
| Only common safe extensions (images, PDF, office, text/CSV, zip, audio/video). HTML, SVG and JS are rejected | `allowedExtensions`, such as `[...DEFAULT_ALLOWED_UPLOAD_EXTENSIONS, '.heic']` |
| No [check of the content](#check-the-content) | `allowedMimeTypes: ['image/*']` |
| 50 MB limit, enforced while streaming | `maxFileSize` |

Every path, including `to`, is confined to `baseDir`. Paths that try to escape
it, through `..` or a symlink, are rejected, both when saving and when reading.

A file that breaks these rules throws an `UploadRejectedError`. Let it through
and the client gets:

| Status | When |
|--------|------|
| 415 | The extension, MIME type or content isn't allowed |
| 413 | The file is larger than `maxFileSize` |
| 400 | No file was sent, or its filename is unsafe |

A `saveAs` or `to` that breaks them is the app's own mistake, so it stays a 500.

### Check the content

Without `allowedMimeTypes`, only the extension is checked, so `photo.png` can
hold anything. Set it on every upload whose type matters. Then all three of
these must be allowed:

- the MIME type the client sent, which it can choose freely;
- the type of the file's extension;
- the type its first bytes show.

```ts
await storage.save(file, { allowedMimeTypes: ['image/*'] });
await storage.save(file, { allowedMimeTypes: ['application/pdf', 'image/png'] });
```

A rejected file isn't written, and doesn't replace the one it would overwrite.

Megh recognizes JPEG, PNG, GIF, WebP, AVIF, HEIC, BMP, TIFF, ICO, PDF, ZIP,
Office and OpenDocument files, MP3, WAV, Ogg, MP4, MOV and WebM. What it can't
do:

- **Text formats** (plain text, CSV, JSON, SVG) have no signature. They pass on
  their extension and MIME type, unless the content is one of the types above.
  The same goes for formats Megh doesn't know, and for MP3 files.
- **Office files are ZIP files.** A ZIP renamed to `.docx` passes as one.
- **It isn't a virus scan.** Only the start of the file is read. A file can be a
  valid image and hold something else after it. Re-encode images with
  [`transform`](#image-transforms) to drop that.

SVG files can hold scripts. `image/*` allows them, but the default extensions
don't, so think twice before adding `.svg` to `allowedExtensions`.

## Configuring

Set the defaults once, for example in a service constructor or at startup:

```ts
storage.configure({
  baseDir: 'storage/files',
  allowedMimeTypes: ['image/*'],
  maxFileSize: 5_000_000,
});
```

`FileStorage` is shared by the whole app, so don't call `configure()` in a
route handler: it would change the uploads of other requests too. Megh logs a
warning when that happens. Override per call instead:

```ts
await storage.save(file, {
  to: 'documents',
  saveAs: 'contract.pdf',
  overwrite: true,
  allowedExtensions: ['.pdf'],
});

await storage.saveAll(files, { to: 'gallery' });
```

## Saving to S3 and other disks

Pass `disk` to save to a [storage disk](/advanced/storage) instead, such as S3,
Azure Blob Storage or Google Cloud Storage. The same checks apply:

```ts
await storage.save(file, { disk: 's3', to: 'avatars' });
```

The result then has the file's `path` on that disk and the `disk` name. See
[Uploads to a disk](/advanced/storage#uploads-to-a-disk).

## Image transforms

With `sharp` installed, resize or convert images as they are saved. The
extension follows the output format:

```ts
await storage.save(file, {
  to: 'avatars',
  transform: { resize: { width: 256, height: 256 }, format: 'webp' },
});
```

`storage.transform({...})` returns a scoped copy of the storage with that
transform applied, so concurrent requests never share transform settings.

## Serving and removing files

`download`, `downloadAs`, `getUploadFile` and `remove` take paths **relative
to `baseDir`**. Anything outside it is rejected, and a missing file gives 404.

```ts
@Get('/:name')
download(@Param('name') name: string) {
  return this.storage.downloadAs(`documents/${name}`, name);
}
```

Download responses get a safely encoded `Content-Disposition` header.

### Public files

Uploads are private until a route sends them. For files anyone may open, such
as avatars, serve one folder of them with `useStaticFiles` (requires
`@fastify/static`):

```ts
app.useStaticFiles({
  root: path.join(process.cwd(), 'storage/uploads/avatars'),
  prefix: '/static/avatars/',
});
```

`staticPath` in the result of `save(file, { to: 'avatars' })` is then the
file's URL. Create the folder before the app starts. Don't serve all of
`storage/uploads`: every file in it would be public.

Uploads are data, so keep `storage/` out of git and on a volume that survives a
deploy, or use a [storage disk](/advanced/storage) such as S3.
