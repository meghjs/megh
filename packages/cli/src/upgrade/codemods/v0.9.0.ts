import type { Codemod } from "../codemod";

/**
 * Codemods for the release after 0.8. Each one follows a section of the
 * upgrade guide (docs/content/getting-started/upgrading-next.md, which
 * becomes the 0.9 guide at release).
 */

export const GUIDE_090 = "https://meghjs.github.io/getting-started/upgrading-next";

/** A .gitignore line that already ignores the `.megh` folder at the root. */
const IGNORES_MEGH = /^\/?\.megh(\/(\*\*?)?)?$/;
/** The line `.megh/` goes after: the one ignoring the build output. */
const DIST_LINE = /^\/?dist(\/(\*\*?)?)?$/;

/** `megh serve` compiles into `.megh/build`, which projects should not commit. */
const gitignoreMegh: Codemod = {
  id: "gitignore-megh",
  version: "0.9.0",
  title: "Ignore .megh/ in .gitignore",
  guide: `${GUIDE_090}#megh-serve-compiles-into-megh-build`,
  text: {
    match: (rel) => rel === ".gitignore",
    transform(text) {
      const lines = text.split("\n");
      const bare = lines.map((l) => l.replace(/\r$/, "").trim());
      if (bare.some((l) => IGNORES_MEGH.test(l))) return text;
      const cr = text.includes("\r\n") ? "\r" : "";
      const dist = bare.findIndex((l) => DIST_LINE.test(l));
      // After the dist line, unless it is the last line without a newline.
      if (dist !== -1 && dist < lines.length - 1) {
        lines.splice(dist + 1, 0, `.megh/${cr}`);
        return lines.join("\n");
      }
      if (text === "") return ".megh/\n";
      const nl = cr + "\n";
      return text.endsWith("\n") ? `${text}.megh/${nl}` : `${text}${nl}.megh/${nl}`;
    },
  },
};

export const codemods090: Codemod[] = [gitignoreMegh];
