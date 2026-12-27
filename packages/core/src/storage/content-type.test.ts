/**
 * `allowedMimeTypes` checks what a file holds, not only what the client says
 * (#263).
 */
import "reflect-metadata";
import fs from "fs";
import os from "os";
import path from "path";
import { Readable } from "stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MeghApplication } from "../core/application";
import { MeghTest } from "../core/testing";
import { Controller } from "../http/controller";
import {
  UploadFile,
  UploadFileFromRequest,
  type MultipartFile,
} from "../http/multipart";
import { Get, Post } from "../http/route-methods";
import { LoggerService } from "../observability/logger";
import { isAllowedContent, readStreamHead } from "./content-type";
import { FileStorage } from "./file-storage";

const hex = (s: string) => Buffer.from(s.replace(/ /g, ""), "hex");
const text = (s: string) => Buffer.from(s, "latin1");
const DOCX =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const bmp = Buffer.alloc(30);
bmp.write("BM", "latin1");
bmp.writeUInt32LE(40, 14);

const FILES: Record<string, [type: string, head: Buffer]> = {
  jpg: ["image/jpeg", hex("ffd8ffe000104a464946")],
  png: ["image/png", hex("89504e470d0a1a0a0000000d")],
  gif: ["image/gif", text("GIF89a\x01\0")],
  webp: ["image/webp", text("RIFF\x10\0\0\0WEBPVP8 ")],
  bmp: ["image/bmp", bmp],
  avif: ["image/avif", text("\0\0\0\x20ftypavif\0\0\0\0")],
  heic: ["image/heic", text("\0\0\0\x18ftypheic\0\0\0\0")],
  tiff: ["image/tiff", text("II*\0\x08\0\0\0")],
  ico: ["image/vnd.microsoft.icon", hex("0000010001002020")],
  pdf: ["application/pdf", text("%PDF-1.7\n")],
  zip: ["application/zip", hex("504b0304140000000800")],
  docx: [DOCX, hex("504b0304140006000800")],
  doc: ["application/msword", hex("d0cf11e0a1b11ae10000")],
  wav: ["audio/wav", text("RIFF\x10\0\0\0WAVEfmt ")],
  mp3: ["audio/mpeg", text("ID3\x04\0\0")],
  mp4: ["video/mp4", text("\0\0\0\x18ftypisom\0\0\0\0")],
  mov: ["video/quicktime", text("\0\0\0\x14ftypqt  \0\0\0\0")],
  webm: ["video/webm", hex("1a45dfa39f4286810142")],
  ogg: ["audio/ogg", text("OggS\0\x02")],
};
const HTML = text("<html><script>alert(1)</script></html>");

describe("isAllowedContent", () => {
  it.each(Object.entries(FILES))("knows %s", (name, [type, head]) => {
    expect(isAllowedContent(head, type, [type])).toBe(true);
    // Not as another type, and not when the content is something else.
    const other = name === "pdf" ? "image/png" : "application/pdf";
    expect(isAllowedContent(head, other, [other])).toBe(false);
    if (name !== "mp3")
      expect(isAllowedContent(HTML, type, [type])).toBe(false);
    expect(isAllowedContent(Buffer.alloc(0), type, [type])).toBe(
      name === "mp3",
    );
  });

  it.each([
    "BMI,weight\n21,70\n22,80\n23,90\n",
    "ID3,title,artist\n1,2,3\n",
    "the wide road",
    "RIFF raff",
    "\xff\xfea\0,\0b\0\n\0",
    "PK,name\n1,2\n",
    "",
  ])("doesn't take the text %j for another format", (s) => {
    expect(isAllowedContent(text(s), "text/csv", ["text/csv"])).toBe(true);
  });

  it("rejects an image that is called text", () => {
    const png = FILES.png[1];
    expect(isAllowedContent(png, "text/plain", ["text/plain"])).toBe(false);
  });

  it("accepts other formats built on ZIP", () => {
    const zip = FILES.zip[1];
    const type = "application/x-sketch";
    expect(isAllowedContent(zip, type, [type])).toBe(true);
    expect(isAllowedContent(zip, "image/x-foo", ["image/*"])).toBe(false);
  });
});

describe("readStreamHead", () => {
  it.each([
    [[]],
    [["a"]],
    [["a", "b".repeat(100), "c"]],
    [["x".repeat(99999)]],
  ])("returns the whole content too", async (chunks: string[]) => {
    const { head, stream } = await readStreamHead(
      Readable.from(chunks.map((c) => Buffer.from(c))),
    );
    const all: Buffer[] = [];
    for await (const c of stream) all.push(c as Buffer);
    const whole = chunks.join("");
    expect(Buffer.concat(all).toString()).toBe(whole);
    expect(head.toString()).toBe(whole.slice(0, 64));
  });
});

describe("uploads", () => {
  let dir: string;
  let cwd: string;

  beforeEach(() => {
    cwd = process.cwd();
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "megh-up-")));
    process.chdir(dir);
  });
  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const file = (name: string, mimetype: string, content: Buffer) =>
    ({
      type: "file",
      filename: name,
      mimetype,
      file: Readable.from([content]),
    }) as unknown as MultipartFile;

  it("go to storage/uploads, not public/", async () => {
    const saved = await new FileStorage().save(
      file("a.txt", "text/plain", text("hi")),
      { saveAs: "a.txt" },
    );
    expect(saved.path).toBe("a.txt");
    await UploadFileFromRequest(
      {
        file: async () => file("b.txt", "text/plain", text("hi")),
      } as never,
      { saveAs: "b.txt" },
    );
    expect(fs.readdirSync(path.join(dir, "storage/uploads"))).toEqual([
      "a.txt",
      "b.txt",
    ]);
    expect(fs.existsSync(path.join(dir, "public"))).toBe(false);
  });

  it("must have an allowed extension type, whatever the client says", async () => {
    await expect(
      new FileStorage().save(file("a.html", "image/gif", FILES.gif[1]), {
        allowedExtensions: null,
        allowedMimeTypes: ["image/*"],
      }),
    ).rejects.toMatchObject({ statusCode: 415 });
  });

  it("may use another name for the same type", async () => {
    const storage = new FileStorage();
    for (const [name, type, allowed, content] of [
      ["a.zip", "application/x-zip-compressed", undefined, FILES.zip[1]],
      ["a.webm", "audio/webm", "audio/*", FILES.webm[1]],
      ["a.m4a", "audio/x-m4a", undefined, text("\0\0\0\x18ftypM4A \0\0\0\0")],
      ["a.mp3", "audio/mpeg", undefined, hex("fffb9064000f")],
    ] as const) {
      await expect(
        storage.save(file(name, type, content), {
          allowedExtensions: null,
          allowedMimeTypes: [allowed ?? type],
        }),
      ).resolves.toBeDefined();
    }
  });

  it("keep the file they would overwrite when they are rejected", async () => {
    const storage = new FileStorage();
    const options = {
      saveAs: "me.png",
      overwrite: true,
      allowedMimeTypes: ["image/*"],
    };
    await storage.save(file("a.png", "image/png", FILES.png[1]), options);
    await expect(
      storage.save(file("b.png", "image/png", HTML), options),
    ).rejects.toThrow("The content of \"b.png\"");
    expect(fs.readFileSync(path.join(dir, "storage/uploads/me.png"))).toEqual(
      FILES.png[1],
    );
  });

  describe("over HTTP", () => {
    afterEach(() => {
      (LoggerService as unknown as { root: unknown }).root = undefined;
    });

    @Controller("/files")
    class FilesController {
      constructor(private readonly storage: FileStorage) {
        storage.configure({ allowedMimeTypes: ["image/*"] });
      }
      @Post("/")
      upload(@UploadFile("file") f: MultipartFile) {
        return this.storage.save(f);
      }
      @Get("/configure")
      configure() {
        this.storage.configure({ maxFileSize: 1000 });
        return { ok: true };
      }
    }
    const http = () => {
      const app = MeghApplication.getInternalApp().useMultipart();
      app.useControllers([FilesController]);
      return MeghTest.from(app);
    };
    const post = (name: string, type: string, content: Buffer) => ({
      headers: { "content-type": "multipart/form-data; boundary=XX" },
      payload: Buffer.concat([
        text(
          `--XX\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`,
        ),
        content,
        text("\r\n--XX--\r\n"),
      ]),
    });

    it("answers 415 for a page sent as an image, and saves a real one", async () => {
      const api = http();
      const send = (name: string, type: string, content: Buffer) =>
        api.post("/files", post(name, type, content));
      const bad = await send("a.png", "image/png", HTML);
      expect(bad.statusCode).toBe(415);
      const good = await send("a.png", "image/png", FILES.png[1]);
      expect(good.statusCode).toBeLessThan(300);
      const [saved, ...rest] = fs.readdirSync(
        path.join(dir, "storage/uploads"),
      );
      expect(rest).toEqual([]);
      expect(fs.readFileSync(path.join(dir, "storage/uploads", saved))).toEqual(
        FILES.png[1],
      );
    });

    it("warns once about configure() in a request, not in a constructor", async () => {
      const lines: string[] = [];
      LoggerService.configure({
        level: "warn",
        destination: { write: (l: string) => void lines.push(l) } as never,
      });
      const count = () =>
        lines.filter((l) => l.includes("FileStorage.configure()")).length;
      const api = http();
      await api.post("/files", post("a.png", "image/png", HTML));
      expect(count()).toBe(0);
      await api.get("/files/configure");
      await api.get("/files/configure");
      expect(count()).toBe(1);
    });
  });
});
