import { SystemUseError } from "../common/exceptions/system-exception";
import { NotFoundException } from "../errors/http-exceptions";

/** A storage disk is misconfigured, a path is invalid, or an operation isn't supported. */
export class StorageError extends SystemUseError {
  constructor(message: string) {
    super(message);
    this.name = "StorageError";
  }
}

/**
 * An upload the client has to change: its type isn't allowed (415), it's too
 * large (413), or it isn't a usable file (400). Answers with `statusCode`
 * when a controller lets it through.
 */
export class UploadRejectedError extends SystemUseError {
  constructor(
    readonly statusCode: 400 | 413 | 415,
    message: string,
  ) {
    super(message);
    this.name = "UploadRejectedError";
  }
}

/**
 * The file isn't on the disk. Extends `NotFoundException`, so a controller
 * that lets it through answers 404.
 */
export class FileNotFoundException extends NotFoundException {
  /** The disk that was read. */
  readonly disk: string;
  /** The path that was asked for. */
  readonly path: string;

  constructor(disk: string, path: string) {
    super("File not found");
    this.disk = disk;
    this.path = path;
  }
}
