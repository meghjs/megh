import fs from "fs";
import { Readable } from "stream";

/** How many leading bytes the signature checks need. */
const HEAD_BYTES = 64;

interface Signature {
  /** The names of this type: one content, so any of them may be sent. */
  types: string[];
  /**
   * For a container: file formats built on it, which start the same but
   * aren't the same type. Unknown `application/*` formats may be too.
   */
  formats?: string[];
  test(head: Buffer): boolean;
}

const ascii = (head: Buffer, start: number, end: number) =>
  head.toString("latin1", start, end);
const startsWith = (text: string) => (head: Buffer) =>
  ascii(head, 0, text.length) === text;

/** The brand of an MP4-like file: the same container holds AVIF, HEIC and MOV. */
const brand = (head: Buffer) =>
  ascii(head, 4, 8) === "ftyp" ? ascii(head, 8, 12) : undefined;

const OOXML = "application/vnd.openxmlformats-officedocument.";
const ODF = "application/vnd.oasis.opendocument.";

const DIB_HEADER_SIZES = new Set([12, 40, 52, 56, 64, 108, 124]);

/**
 * Known file signatures. Text formats (plain text, CSV, JSON, SVG) have none.
 * Short signatures check a second field, so that a text file that happens to
 * start with "BM" or "ID3" isn't taken for an image or a song.
 */
const SIGNATURES: Signature[] = [
  {
    types: ["image/jpeg", "image/jpg", "image/pjpeg"],
    test: startsWith("\xff\xd8\xff"),
  },
  { types: ["image/png"], test: startsWith("\x89PNG\r\n\x1a\n") },
  { types: ["image/gif"], test: (h) => /^GIF8[79]a/.test(ascii(h, 0, 6)) },
  {
    types: ["image/webp"],
    test: (h) => ascii(h, 0, 4) === "RIFF" && ascii(h, 8, 12) === "WEBP",
  },
  {
    types: ["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"],
    test: (h) => ascii(h, 0, 4) === "RIFF" && ascii(h, 8, 12) === "WAVE",
  },
  {
    types: ["image/bmp", "image/x-ms-bmp"],
    test: (h) =>
      ascii(h, 0, 2) === "BM" &&
      h.length >= 18 &&
      DIB_HEADER_SIZES.has(h.readUInt32LE(14)),
  },
  {
    types: ["image/tiff"],
    test: (h) => ["II*\0", "MM\0*"].includes(ascii(h, 0, 4)),
  },
  {
    types: ["image/vnd.microsoft.icon", "image/x-icon"],
    test: startsWith("\0\0\x01\0"),
  },
  {
    types: ["image/avif"],
    test: (h) => ["avif", "avis"].includes(brand(h) ?? ""),
  },
  {
    types: ["image/heic", "image/heif"],
    test: (h) => /^(?:he[iv][a-z]|mif1|msf1)$/.test(brand(h) ?? ""),
  },
  {
    types: ["video/quicktime"],
    test: (h) =>
      brand(h) === "qt  " ||
      // Older QuickTime files have no brand.
      (h[0] < 0x20 && /^(?:moov|mdat|wide)$/.test(ascii(h, 4, 8))),
  },
  {
    types: ["video/mp4", "audio/mp4", "audio/x-m4a", "audio/m4a"],
    test: (h) => brand(h) !== undefined,
  },
  {
    types: ["video/webm", "audio/webm", "video/x-matroska"],
    test: startsWith("\x1a\x45\xdf\xa3"),
  },
  {
    types: ["audio/ogg", "video/ogg", "application/ogg"],
    test: startsWith("OggS\0"),
  },
  {
    // Files without an ID3 tag have no reliable signature: see UNSIGNED.
    types: ["audio/mpeg", "audio/mp3"],
    test: (h) => ascii(h, 0, 3) === "ID3" && h[3] >= 2 && h[3] <= 4,
  },
  {
    types: ["application/pdf"],
    test: (h) => /^(?:\xef\xbb\xbf)?\s*%PDF-/.test(ascii(h, 0, HEAD_BYTES)),
  },
  {
    types: [
      "application/zip",
      "application/x-zip-compressed",
      "application/x-zip",
    ],
    formats: [
      `${OOXML}wordprocessingml.document`,
      `${OOXML}spreadsheetml.sheet`,
      `${OOXML}presentationml.presentation`,
      `${ODF}text`,
      `${ODF}spreadsheet`,
      `${ODF}presentation`,
    ],
    // The last two: an empty and a split archive.
    test: (h) => /^PK(?:\x03\x04|\x05\x06|\x07\x08)/.test(ascii(h, 0, 4)),
  },
  {
    // Old Office files, in an OLE container.
    types: [],
    formats: [
      "application/msword",
      "application/vnd.ms-excel",
      "application/vnd.ms-powerpoint",
    ],
    test: startsWith("\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
  },
];

/** Types whose files may lack the signature above. */
const UNSIGNED = new Set(["audio/mpeg", "audio/mp3"]);

const allTypes = (s: Signature) => [...s.types, ...(s.formats ?? [])];

const signatureOf = (type: string | undefined) =>
  type === undefined
    ? undefined
    : SIGNATURES.find((s) => allTypes(s).includes(type));

/** Is `type` in `allowed`? An entry ending in `/*` matches a whole family. */
export function isAllowedType(type: string, allowed: string[]): boolean {
  return allowed.some((entry) => {
    const want = entry.toLowerCase();
    return want.endsWith("/*")
      ? type.startsWith(want.slice(0, -1))
      : type === want;
  });
}

/** Is `type`, or another name for it, in `allowed`? */
export function isAllowedKind(type: string, allowed: string[]): boolean {
  const names = SIGNATURES.find((s) => s.types.includes(type))?.types;
  return (names ?? [type]).some((t) => isAllowedType(t, allowed));
}

/**
 * Do a file's first bytes fit `allowed`? `expected` is the type its name (or
 * the client) says it has. Content with a known signature must be of an
 * allowed type, and content without one must not claim a type that has one.
 */
export function isAllowedContent(
  head: Buffer,
  expected: string | undefined,
  allowed: string[],
): boolean {
  const found = SIGNATURES.find((s) => s.test(head));
  const claimed = signatureOf(expected);
  if (!found) return !claimed || UNSIGNED.has(expected!);
  if (allTypes(found).some((t) => isAllowedType(t, allowed))) return true;
  // Another format built on ZIP or OLE; its name was checked against `allowed`.
  return !!found.formats && !claimed && !!expected?.startsWith("application/");
}

/** The first bytes of a file on disk. */
export async function readFileHead(filepath: string): Promise<Buffer> {
  const file = await fs.promises.open(filepath, "r");
  try {
    const { buffer, bytesRead } = await file.read(
      Buffer.alloc(HEAD_BYTES),
      0,
      HEAD_BYTES,
      0,
    );
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/**
 * Read the first bytes of `source`, and return them with a stream of the
 * whole content. `source` itself is used up. Destroying the returned stream
 * destroys `source`.
 */
export async function readStreamHead(
  source: NodeJS.ReadableStream,
): Promise<{ head: Buffer; stream: Readable }> {
  const iterator = (source as AsyncIterable<Buffer | string>)[
    Symbol.asyncIterator
  ]();
  const chunks: Buffer[] = [];
  let size = 0;
  while (size < HEAD_BYTES) {
    const { value, done } = await iterator.next();
    if (done) break;
    const chunk = Buffer.from(value);
    chunks.push(chunk);
    size += chunk.length;
  }
  const start = Buffer.concat(chunks);
  async function* whole() {
    try {
      if (start.length) yield start;
      for (;;) {
        const { value, done } = await iterator.next();
        if (done) return;
        yield value;
      }
    } finally {
      await iterator.return?.();
    }
  }
  return {
    head: start.subarray(0, HEAD_BYTES),
    stream: Readable.from(whole()),
  };
}
