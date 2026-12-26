/**
 * Finds regular expressions that can take exponential time (ReDoS), such as
 * `/^(a+)+$/`: a short input that almost matches blocks the server for minutes.
 *
 * A pattern does that when, inside a loop, the same text can be matched in
 * more than one way. So the pattern becomes a graph of its characters, and we
 * look for two different paths from a character back to itself on the same
 * text. Looking for nested quantifiers alone would also flag safe patterns
 * like `/^[a-z]+(-[a-z]+)*$/`.
 *
 * It is a warning, not protection. It doesn't follow backreferences or inline
 * flags, gives up on very large patterns, and leaves out patterns that are
 * only polynomially slow, such as `/\s+$/`.
 */
import { internalLogger } from "../observability/internal-logger";

/** `@Matches` patterns not checked yet, with the property each is on. */
let unchecked: Array<{ pattern: RegExp; property: string }> = [];

/** @internal Remember a pattern for the check at startup. */
export function trackPattern(
  pattern: string | RegExp,
  modifiers: string | undefined,
  property: string,
) {
  try {
    unchecked.push({ pattern: new RegExp(pattern, modifiers), property });
  } catch {
    // An invalid pattern: validation reports it.
  }
}

/** @internal Warn about each slow pattern once, when the app starts. */
export function warnAboutSlowPatterns() {
  const patterns = unchecked;
  unchecked = [];
  for (const { pattern, property } of patterns) {
    if (!isSlowPattern(pattern)) continue;
    internalLogger("validation").warn(
      `@Matches(${pattern}) on ${property} can block the server: some short inputs take ` +
        "minutes to check, because the pattern can match the same text in many ways. " +
        "Rewrite it so each part matches in one way, and add @MaxLength. " +
        "See https://meghjs.github.io/core-concept/validation#slow-patterns",
    );
  }
}

type Node =
  | { type: "char"; source: string }
  | { type: "sequence" | "choice"; items: Node[] }
  | { type: "repeat"; item: Node; min: number; max: number }
  /** `^`, `$`, `\b`: matches no text, but can fail. */
  | { type: "assert" }
  | { type: "look"; item: Node };

/** Stop here rather than slow down startup. */
const MAX_POSITIONS = 200;
const MAX_STEPS = 200_000;
/** Longer repeats are treated as loops, or cut to this many copies. */
const MAX_COPIES = 16;

/** Can matching `pattern` take exponential time on some input? */
export function isSlowPattern(pattern: RegExp): boolean {
  try {
    const looks: Node[] = [];
    const tree = parse(pattern, looks);
    const alphabet = buildAlphabet(pattern);
    const budget = { steps: 0 };
    return [tree, ...looks].some((node) =>
      isAmbiguousLoop(node, alphabet, budget),
    );
  } catch {
    // Too large, or syntax this parser doesn't know. Never stop an app over a warning.
    return false;
  }
}

// ----- parsing -------------------------------------------------------------

/** Lookarounds are matched on their own, so their contents go to `looks`. */
function parse({ source, flags }: RegExp, looks: Node[]): Node {
  const unicodeSets = flags.includes("v");
  let i = 0;

  const choice = (): Node => {
    const items = [sequence()];
    while (source[i] === "|") {
      i++;
      items.push(sequence());
    }
    return items.length === 1 ? items[0] : { type: "choice", items };
  };

  const sequence = (): Node => {
    const items: Node[] = [];
    while (i < source.length && source[i] !== "|" && source[i] !== ")") {
      items.push(quantified(atom()));
    }
    return { type: "sequence", items };
  };

  const quantified = (item: Node): Node => {
    const m = /^(?:([*+?])|\{(\d+)(?:(,)(\d*))?\})\??/.exec(source.slice(i));
    if (!m) return item;
    i += m[0].length;
    if (m[1]) {
      return {
        type: "repeat",
        item,
        min: m[1] === "+" ? 1 : 0,
        max: m[1] === "?" ? 1 : Infinity,
      };
    }
    const min = Number(m[2]);
    const max = !m[3] ? min : m[4] === "" ? Infinity : Number(m[4]);
    return { type: "repeat", item, min, max };
  };

  const atom = (): Node => {
    const c = source[i];
    if (c === "(") {
      const open = /^\((?:\?(?:(<?[=!])|<[^>]+>|[a-z-]*:))?/.exec(
        source.slice(i),
      )!;
      i += open[0].length;
      const item = choice();
      i++; // ")"
      if (!open[1]) return item;
      looks.push(item);
      return { type: "look", item };
    }
    if (c === "^" || c === "$") {
      i++;
      return { type: "assert" };
    }
    const start = i;
    if (c === "[") {
      let depth = 0;
      do {
        if (source[i] === "\\") i++;
        else if (source[i] === "[" && (depth === 0 || unicodeSets)) depth++;
        else if (source[i] === "]") depth--;
        i++;
      } while (depth > 0 && i < source.length);
      return { type: "char", source: source.slice(start, i) };
    }
    if (c === "\\") {
      const escape =
        /^\\(?:k<[^>]+>|[1-9]\d*|u\{[^}]+\}|u[\da-f]{4}|x[\da-f]{2}|c[a-z]|[pP]\{[^}]+\}|[^])/i.exec(
          source.slice(i),
        )![0];
      i += escape.length;
      if (/^\\[bB]$/.test(escape)) return { type: "assert" };
      if (/^\\(?:[1-9]|k<)/.test(escape))
        return { type: "sequence", items: [] };
      return { type: "char", source: escape };
    }
    i += source.codePointAt(i)! > 0xffff ? 2 : 1;
    return { type: "char", source: source.slice(start, i) };
  };

  return choice();
}

// ----- which characters an atom matches --------------------------------------

/** For an atom, a bit for each sample character it matches. */
type Alphabet = (atom: string) => bigint;

/**
 * Sample characters: ASCII, some others, and any the pattern names. The regex
 * engine itself says which of them an atom matches.
 */
function buildAlphabet({ source, flags }: RegExp): Alphabet {
  const chars = new Set("\u00a0éßжñ中あ\u2028😀");
  for (let c = 0; c < 128; c++) chars.add(String.fromCharCode(c));
  for (const c of source) chars.add(c);
  const samples = [...chars];
  const cache = new Map<string, bigint>();
  return (atom) => {
    let bits = cache.get(atom);
    if (bits === undefined) {
      const regex = new RegExp(`^(?:${atom})$`, flags.replace(/[gym]/g, ""));
      bits = 0n;
      samples.forEach((c, i) => {
        if (regex.test(c)) bits! |= 1n << BigInt(i);
      });
      cache.set(atom, bits);
    }
    return bits;
  };
}

// ----- the graph -------------------------------------------------------------

/** A state. `chars` states consume a character; others are free to pass. */
type State = { id: number; chars?: bigint; assert?: boolean; next: State[] };

function isAmbiguousLoop(
  tree: Node,
  alphabet: Alphabet,
  budget: { steps: number },
): boolean {
  const states: State[] = [];
  let positions = 0;
  const state = (extra: Partial<State> = {}): State => {
    const s = { id: states.length, next: [], ...extra };
    states.push(s);
    return s;
  };

  /** Add `node` after `from`; returns the state it ends in. */
  const build = (node: Node, from: State): State => {
    switch (node.type) {
      case "char": {
        if (++positions > MAX_POSITIONS) throw new Error("too large");
        const s = state({ chars: alphabet(node.source) });
        from.next.push(s);
        return s;
      }
      case "sequence":
        return node.items.reduce((at, item) => build(item, at), from);
      case "choice": {
        const end = state();
        for (const item of node.items) {
          const start = state();
          from.next.push(start);
          build(item, start).next.push(end);
        }
        return end;
      }
      case "assert":
      case "look": {
        // A lookaround doesn't limit what the loop around it can repeat.
        const s = state({ assert: node.type === "assert" });
        from.next.push(s);
        return s;
      }
      case "repeat":
        return buildRepeat(node.item, node.min, node.max, from);
    }
  };

  const buildRepeat = (item: Node, min: number, max: number, from: State) => {
    // `(a+){20}` is as bad as `(a+)+` in practice.
    const loops =
      max - min > MAX_COPIES || (max >= MAX_COPIES / 2 && hasLoop(item));
    let at = from;
    const copies = loops ? Math.min(min, 1) : Math.min(min, MAX_COPIES);
    for (let n = 1; n < copies; n++) at = build(item, at);
    if (loops) {
      const loop = state();
      const end = state();
      at.next.push(loop);
      build(item, loop).next.push(end);
      end.next.push(loop);
      if (min > 0) return end;
      const out = state();
      at.next.push(out);
      end.next.push(out);
      return out;
    }
    if (copies > 0) at = build(item, at);
    const out = state();
    at.next.push(out);
    for (let n = min; n < max; n++) {
      at = build(item, at);
      at.next.push(out);
    }
    return out;
  };

  const start = state();
  const accept = state();
  build(tree, start).next.push(accept);

  // For each character state, the character states that can come next, and
  // whether there is more than one way to get there.
  const chars = states.filter((s) => s.chars !== undefined);
  const follow = new Map<State, Map<State, number>>();
  /** States from which the whole pattern can end, whatever text comes next. */
  const canEnd = new Set<State>();
  for (const from of chars) {
    const ways = new Map<State, number>();
    const used = new Set<string>();
    const walk = (s: State) => {
      for (const next of s.next) {
        if (++budget.steps > MAX_STEPS) throw new Error("too large");
        if (next === accept) canEnd.add(from);
        if (next.assert) continue;
        if (next.chars !== undefined) {
          ways.set(next, (ways.get(next) ?? 0) + 1);
          continue;
        }
        // Each step once per path: JavaScript stops an empty loop round.
        const step = `${s.id}>${next.id}`;
        if (used.has(step)) continue;
        used.add(step);
        walk(next);
        used.delete(step);
      }
    };
    walk(from);
    follow.set(from, ways);
  }

  const seen = new Set<State>();
  for (const first of chars) {
    if (seen.has(first)) continue;
    const loop = loopOf(first, follow);
    loop.forEach((s) => seen.add(s));
    // If the pattern can stop anywhere in the loop, it never has to go back.
    if (loop.size === 0 || [...loop].every((s) => canEnd.has(s))) continue;
    if (hasTwoPaths(loop, follow, budget)) return true;
  }
  return false;
}

function hasLoop(node: Node): boolean {
  if (node.type === "repeat")
    return node.max - node.min > MAX_COPIES || hasLoop(node.item);
  return "items" in node && node.items.some(hasLoop);
}

type Follow = Map<State, Map<State, number>>;

/** The states that `first` can reach and that can reach it back. */
function loopOf(first: State, follow: Follow): Set<State> {
  const reach = (edges: (s: State) => Iterable<State>) => {
    const found = new Set<State>();
    const todo = [first];
    for (let s = todo.pop(); s; s = todo.pop()) {
      for (const next of edges(s)) {
        if (!found.has(next)) {
          found.add(next);
          todo.push(next);
        }
      }
    }
    return found;
  };
  const back = new Map<State, State[]>();
  for (const [from, ways] of follow) {
    for (const to of ways.keys()) {
      back.set(to, [...(back.get(to) ?? []), from]);
    }
  }
  const ahead = reach((s) => follow.get(s)!.keys());
  const behind = reach((s) => back.get(s) ?? []);
  return new Set([...ahead].filter((s) => behind.has(s)));
}

/** Can the loop read some text in two ways, starting and ending together? */
function hasTwoPaths(
  loop: Set<State>,
  follow: Follow,
  budget: { steps: number },
): boolean {
  // Follow two readers of the same text, starting from the same state.
  const back = new Map<string, Array<[State, State]>>();
  const key = (a: State, b: State) => `${a.id},${b.id}`;
  const todo = [...loop].map((s): [State, State] => [s, s]);
  const seen = new Set(todo.map(([a, b]) => key(a, b)));
  for (let pair = todo.pop(); pair; pair = todo.pop()) {
    const [a, b] = pair;
    for (const [nextA, ways] of follow.get(a)!) {
      if (!loop.has(nextA) || !nextA.chars) continue;
      if (a === b && ways > 1) return true;
      for (const nextB of follow.get(b)!.keys()) {
        if (++budget.steps > MAX_STEPS) throw new Error("too large");
        if (!loop.has(nextB) || !(nextA.chars & nextB.chars!)) continue;
        const k = key(nextA, nextB);
        const from = back.get(k);
        if (from) from.push(pair);
        else back.set(k, [pair]);
        if (!seen.has(k)) {
          seen.add(k);
          todo.push([nextA, nextB]);
        }
      }
    }
  }
  // They parted if a pair of different states leads back to the same state.
  const met = [...loop].map((s): [State, State] => [s, s]);
  const visited = new Set<string>();
  for (let pair = met.pop(); pair; pair = met.pop()) {
    for (const before of back.get(key(...pair)) ?? []) {
      if (before[0] !== before[1]) return true;
      const k = key(...before);
      if (!visited.has(k)) {
        visited.add(k);
        met.push(before);
      }
    }
  }
  return false;
}
