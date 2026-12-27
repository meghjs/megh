/**
 * Quotes in generated TypeScript: single, as Megh's templates and docs use.
 * New files are converted as a whole; code added to an existing file takes
 * the quotes that file uses.
 */

/** Code after which a `/` starts a regular expression rather than a division. */
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\b(?:return|typeof|case|in|of|do|else|void|delete|await|yield))\s*$/;

/** The end of the literal starting at `start` with the delimiter `source[start]`. */
function literalEnd(source: string, start: number): number {
  const delimiter = source[start];
  let inClass = false;
  for (let i = start + 1; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") i++;
    else if (c === "\n") return i; // not closed: leave the line alone
    else if (delimiter === "/" && c === "[") inClass = true;
    else if (delimiter === "/" && c === "]") inClass = false;
    else if (c === delimiter && !inClass) return i + 1;
  }
  return source.length;
}

/** `literal` in `quote`s, unless its text contains that quote. */
function requote(literal: string, quote: string): string {
  const from = literal[0];
  if (from === quote || literal.length < 2 || literal[literal.length - 1] !== from) return literal;
  const body = literal.slice(1, -1);
  if (body.includes(quote)) return literal;
  return quote + body.replace(/\\(.)/gs, (all, c: string) => (c === from ? c : all)) + quote;
}

/**
 * Put the string literals of `source` (TypeScript without JSX) in `quote`s.
 * Comments, template text and regular expressions stay as they are, and so
 * does a string that contains the quote: `"Can't"`.
 */
export function withQuotes(source: string, quote: "'" | '"'): string {
  let out = "";
  let i = 0;
  // Braces open inside each `${`, to find the `}` that goes back to the template's text.
  const templates: number[] = [];
  const templateText = () => {
    while (i < source.length) {
      if (source[i] === "\\") {
        out += source.slice(i, i + 2);
        i += 2;
      } else if (source.startsWith("${", i)) {
        out += "${";
        i += 2;
        templates.push(0);
        return;
      } else {
        const c = source[i++];
        out += c;
        if (c === "`") return;
      }
    }
  };
  const copyTo = (end: number) => {
    out += source.slice(i, end);
    i = end;
  };

  while (i < source.length) {
    const c = source[i];
    if (source.startsWith("//", i)) {
      const end = source.indexOf("\n", i);
      copyTo(end === -1 ? source.length : end);
    } else if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      copyTo(end === -1 ? source.length : end + 2);
    } else if (c === "'" || c === '"') {
      const end = literalEnd(source, i);
      out += requote(source.slice(i, end), quote);
      i = end;
    } else if (c === "/" && BEFORE_REGEX.test(out.slice(-40))) {
      copyTo(literalEnd(source, i));
    } else {
      out += c;
      i++;
      if (c === "`") templateText();
      else if (templates.length && c === "{") templates[templates.length - 1]++;
      else if (templates.length && c === "}" && templates[templates.length - 1]-- === 0) {
        templates.pop();
        templateText();
      }
    }
  }
  return out;
}

/** The quotes a file uses, from its imports: single when it has none. */
export function quotesOf(source: string): "'" | '"' {
  return /\bfrom\s+"/.test(source) && !/\bfrom\s+'/.test(source) ? '"' : "'";
}

/** `code` in the quotes `source` uses, to add it there. */
export const matchQuotes = (code: string, source: string) => withQuotes(code, quotesOf(source));
