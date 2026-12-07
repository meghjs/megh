/**
 * PathHelper: file path utilities as a facade and as a chain.
 *
 *   PathHelper.getCurrentDirectory()                                   // process.cwd()
 *   await PathHelper.getFileInfo("uploads/report.pdf")                 // { size, mimeType, ... }
 *   PathHelper("src").join("features", "billing").withExtension(".ts").asString()
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mime from "mime";

export type FileInfo = {
  /** The absolute path. */
  path: string;
  /** File name without the extension: `report`. */
  name: string;
  /** File name with the extension: `report.pdf`. */
  base: string;
  /** Extension with the dot, `.pdf`, or "" when there is none. */
  extension: string;
  /** The folder the file is in. */
  directory: string;
  /** Size in bytes. */
  size: number;
  isFile: boolean;
  isDirectory: boolean;
  isSymbolicLink: boolean;
  createdAt: Date;
  modifiedAt: Date;
  /** From the extension, e.g. `application/pdf`; `null` when unknown or a folder. */
  mimeType: string | null;
};

function info(file: string, stat: fs.Stats, link: boolean): FileInfo {
  const abs = path.resolve(file);
  const parsed = path.parse(abs);
  return {
    path: abs,
    name: parsed.name,
    base: parsed.base,
    extension: parsed.ext,
    directory: parsed.dir,
    size: stat.size,
    isFile: stat.isFile(),
    isDirectory: stat.isDirectory(),
    isSymbolicLink: link,
    createdAt: stat.birthtime,
    modifiedAt: stat.mtime,
    mimeType: stat.isDirectory() ? null : mime.getType(parsed.base),
  };
}

/** Details of a file or folder. Rejects when it doesn't exist. */
async function getFileInfo(file: string): Promise<FileInfo> {
  const [stat, lstat] = await Promise.all([
    fs.promises.stat(file),
    fs.promises.lstat(file),
  ]);
  return info(file, stat, lstat.isSymbolicLink());
}

/** Details of a file or folder. Throws when it doesn't exist. */
function getFileInfoSync(file: string): FileInfo {
  return info(file, fs.statSync(file), fs.lstatSync(file).isSymbolicLink());
}

/** The process's working directory. */
function getCurrentDirectory() {
  return process.cwd();
}

/**
 * The folder a module is in: pass `import.meta.url` (ESM) or `__filename`
 * (CommonJS). ESM has no `__dirname`; this is the replacement.
 */
function directoryOf(moduleUrlOrFile: string) {
  return path.dirname(
    moduleUrlOrFile.startsWith("file:")
      ? fileURLToPath(moduleUrlOrFile)
      : moduleUrlOrFile,
  );
}

/** Forward slashes, on every OS: `src\\app.ts` → `src/app.ts`. */
function toPosix(file: string) {
  return file.split(path.sep).join("/").replace(/\\/g, "/");
}

/**
 * True when `file` is `root` or inside it, after resolving `..`. Use it on
 * paths built from user input, before reading or writing them:
 *
 *   if (!PathHelper.isInside(uploadsDir, requested)) throw new ForbiddenException();
 */
function isInside(root: string, file: string) {
  const r = path.resolve(root);
  const f = path.resolve(r, file);
  const rel = path.relative(r, f);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** `file` with its extension replaced (or added): `withExtension("a.ts", ".js")` → `a.js`. */
function withExtension(file: string, extension: string) {
  const ext =
    extension && !extension.startsWith(".") ? `.${extension}` : extension;
  const parsed = path.parse(file);
  return path.join(parsed.dir, parsed.name + ext);
}

async function exists(file: string) {
  try {
    await fs.promises.access(file);
    return true;
  } catch {
    return false;
  }
}

/** A path in a chain. Each step returns a new `FluentPath`; end with `asString()`. */
export class FluentPath {
  constructor(private readonly value: string) {}

  private next(value: string) {
    return new FluentPath(value);
  }

  join(...parts: string[]) {
    return this.next(path.join(this.value, ...parts));
  }
  /** Absolute, resolved against the working directory (or the parts after it). */
  resolve(...parts: string[]) {
    return this.next(path.resolve(this.value, ...parts));
  }
  /** This path relative to `from`. */
  relativeTo(from: string) {
    return this.next(path.relative(from, this.value));
  }
  normalize() {
    return this.next(path.normalize(this.value));
  }
  toPosix() {
    return this.next(toPosix(this.value));
  }
  /** The folder this path is in. */
  parent() {
    return this.next(path.dirname(this.value));
  }
  withExtension(extension: string) {
    return this.next(withExtension(this.value, extension));
  }
  /** Replace the file name, keeping the folder: `withBase("b.txt")`. */
  withBase(base: string) {
    return this.next(path.join(path.dirname(this.value), base));
  }

  /** File name with the extension. */
  basename() {
    return path.basename(this.value);
  }
  /** File name without the extension. */
  fileName() {
    return path.parse(this.value).name;
  }
  /** Extension with the dot, or "". */
  extension() {
    return path.extname(this.value);
  }
  /** The folder, as a string. */
  directory() {
    return path.dirname(this.value);
  }
  isAbsolute() {
    return path.isAbsolute(this.value);
  }
  isInside(root: string) {
    return isInside(root, this.value);
  }
  mimeType() {
    return mime.getType(this.value);
  }

  exists() {
    return exists(this.value);
  }
  existsSync() {
    return fs.existsSync(this.value);
  }
  info() {
    return getFileInfo(this.value);
  }
  infoSync() {
    return getFileInfoSync(this.value);
  }

  asString() {
    return this.value;
  }
  toString() {
    return this.value;
  }
  valueOf() {
    return this.value;
  }
  toJSON() {
    return this.value;
  }
}

const facade = {
  getCurrentDirectory,
  directoryOf,
  getFileInfo,
  getFileInfoSync,
  join: (...parts: string[]) => path.join(...parts),
  resolve: (...parts: string[]) => path.resolve(...parts),
  relative: (from: string, to: string) => path.relative(from, to),
  normalize: (file: string) => path.normalize(file),
  toPosix,
  isInside,
  withExtension,
  basename: (file: string) => path.basename(file),
  /** File name without the extension (`name` is taken by every function). */
  fileName: (file: string) => path.parse(file).name,
  extension: (file: string) => path.extname(file),
  directory: (file: string) => path.dirname(file),
  isAbsolute: (file: string) => path.isAbsolute(file),
  mimeType: (file: string) => mime.getType(file),
  exists,
  existsSync: (file: string) => fs.existsSync(file),
  /** The OS path separator: `/` or `\\`. */
  separator: path.sep,
};

export type PathHelperType = ((value?: string) => FluentPath) & typeof facade;

/**
 * Path utilities. Call it with a path (or nothing for the working
 * directory) for a chain, or use its methods directly.
 */
export const PathHelper: PathHelperType = Object.assign(
  (value?: string) => new FluentPath(value ?? process.cwd()),
  facade,
);
