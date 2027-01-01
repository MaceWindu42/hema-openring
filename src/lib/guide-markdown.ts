// A small markdown reader for the project's own guides, so the server can
// show them with no internet and no extra package. It turns the text into a
// typed tree, and the page builds React elements from it: nothing in a guide
// is ever put on the page as HTML.
//
// It reads what the guides use: headings (with the anchors GitHub makes),
// paragraphs, bold, italic, code, code blocks, links, lists inside lists,
// tables, quotes and rules. A picture shows as its words. Anything else
// comes out as the text that was written.
//
// No server-only imports: used by pages in the browser as well.
import { GUIDES, GUIDE_BASE, PROJECT_URL } from "./app";

export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "bold"; children: Inline[] }
  | { type: "italic"; children: Inline[] }
  // "outside" is a link that leaves this server, so needs the internet.
  | { type: "link"; href: string; outside: boolean; children: Inline[] };

export type Block =
  | { type: "heading"; level: number; id: string; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "code"; text: string }
  // "tight" lists have no blank lines, so their items are not spaced out.
  | { type: "list"; ordered: boolean; start: number; tight: boolean; items: Block[][] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] }
  | { type: "quote"; children: Block[] }
  | { type: "rule" };

// Turns a link as written in a guide into where it goes, or null to leave
// only its words. "file" is the guide's path under docs/.
export function resolveGuideLink(href: string, file: string): { href: string; outside: boolean } | null {
  if (href.startsWith("#")) return { href, outside: false };
  if (/^https?:\/\//i.test(href)) return { href, outside: true };
  if (href.startsWith("/desk/")) return { href, outside: false };
  // Any other kind of address (mailto:, javascript:, //host) is not a link.
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("/")) return null;
  const [target, anchor] = href.split("#", 2);
  const parts = ["docs", ...file.split("/").slice(0, -1)];
  for (const part of target.split("/")) {
    if (part === "..") {
      if (parts.length === 0) return null;
      parts.pop();
    } else if (part !== "." && part !== "") parts.push(part);
  }
  const repoPath = parts.join("/");
  const hash = anchor ? `#${anchor}` : "";
  const guide = GUIDES.find((item) => `docs/${item.file}` === repoPath);
  if (guide) return { href: `${GUIDE_BASE}/${guide.slug}${hash}`, outside: false };
  // A file of the project that does not ship with the server.
  return { href: `${PROJECT_URL}/blob/main/${repoPath}${hash}`, outside: true };
}

// The words of some inline text, without its marks.
export function plainText(nodes: readonly Inline[]): string {
  return nodes.map((node) => ("text" in node ? node.text : plainText(node.children))).join("");
}

// The anchor GitHub gives a heading: lower case, punctuation dropped, each
// space a hyphen, and a number after a repeat.
export function headingAnchor(text: string, used: Map<string, number>): string {
  const base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-");
  let anchor = base;
  while (used.has(anchor)) {
    const next = (used.get(base) ?? 0) + 1;
    used.set(base, next);
    anchor = `${base}-${next}`;
  }
  used.set(anchor, 0);
  return anchor;
}

type Resolve = (href: string) => { href: string; outside: boolean } | null;

// Where the run of code starting at "from" ends, or -1.
function codeEnd(text: string, from: number, ticks: number): number {
  const run = /`+/g;
  run.lastIndex = from;
  for (let found = run.exec(text); found; found = run.exec(text)) if (found[0].length === ticks) return found.index;
  return -1;
}

// The next "mark" from "from", passing over code and escaped characters.
function closing(text: string, from: number, mark: string): number {
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === "`") {
      const ticks = /^`+/.exec(text.slice(i))![0].length;
      const end = codeEnd(text, i + ticks, ticks);
      i = (end < 0 ? i : end) + ticks - 1;
    } else if (text.startsWith(mark, i) && text[i - 1] !== " ") return i;
  }
  return -1;
}

// The bracket that closes the one at "open".
function matching(text: string, open: number, left: string, right: string): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "\\") i += 1;
    else if (text[i] === left) depth += 1;
    else if (text[i] === right && (depth -= 1) === 0) return i;
  }
  return -1;
}

export function parseInline(text: string, resolve: Resolve): Inline[] {
  const out: Inline[] = [];
  let words = "";
  const flush = () => {
    if (words) out.push({ type: "text", text: words });
    words = "";
  };
  const put = (node: Inline) => {
    flush();
    out.push(node);
  };
  for (let i = 0; i < text.length; ) {
    const char = text[i];
    const rest = text.slice(i);
    if (char === "\\" && /^[!-/:-@[-`{-~]$/.test(text[i + 1] ?? "")) {
      words += text[i + 1];
      i += 2;
      continue;
    }
    if (char === "`") {
      const ticks = /^`+/.exec(rest)![0].length;
      const end = codeEnd(text, i + ticks, ticks);
      if (end >= 0) {
        const code = text.slice(i + ticks, end);
        put({ type: "code", text: /^ .*\S.* $/.test(code) ? code.slice(1, -1) : code });
        i = end + ticks;
      } else {
        words += "`".repeat(ticks);
        i += ticks;
      }
      continue;
    }
    if (char === "[" || rest.startsWith("![")) {
      const picture = char === "!";
      const open = picture ? i + 1 : i;
      const label = matching(text, open, "[", "]");
      const end = label >= 0 && text[label + 1] === "(" ? matching(text, label + 1, "(", ")") : -1;
      if (end >= 0) {
        const inner = text.slice(open + 1, label);
        if (picture) words += inner;
        else {
          const target = resolve(text.slice(label + 2, end).trim().split(/\s+/)[0]);
          const children = parseInline(inner, resolve);
          if (target) put({ type: "link", ...target, children });
          else {
            flush();
            out.push(...children);
          }
        }
        i = end + 1;
        continue;
      }
    }
    const auto = char === "<" ? /^<(https?:\/\/[^\s<>]+)>/i.exec(rest) : null;
    if (auto) {
      put({ type: "link", href: auto[1], outside: true, children: [{ type: "text", text: auto[1] }] });
      i += auto[0].length;
      continue;
    }
    // Bold, then italic. An underscore inside a word is only an underscore.
    const mark = rest.startsWith("**") ? "**" : char === "*" || (char === "_" && !/\w/.test(text[i - 1] ?? "")) ? char : null;
    if (mark && text[i + mark.length] && text[i + mark.length] !== " ") {
      const end = closing(text, i + mark.length + 1, mark);
      if (end >= 0 && !(mark === "_" && /\w/.test(text[end + 1] ?? ""))) {
        const children = parseInline(text.slice(i + mark.length, end), resolve);
        put(mark === "**" ? { type: "bold", children } : { type: "italic", children });
        i = end + mark.length;
        continue;
      }
    }
    words += mark ?? char;
    i += mark ? mark.length : 1;
  }
  flush();
  return out;
}

const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const FENCE = /^( {0,3})(`{3,}|~{3,})/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])( +|$)(.*)$/;
const QUOTE = /^ {0,3}> ?/;
const TABLE_LINE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

const startsTable = (lines: readonly string[], at: number) => lines[at].includes("|") && (lines[at + 1] ?? "").includes("|") && TABLE_LINE.test(lines[at + 1]);

// Whether a line starts something other than more of a paragraph.
const interrupts = (lines: readonly string[], at: number) =>
  HEADING.test(lines[at]) || FENCE.test(lines[at]) || RULE.test(lines[at]) || ITEM.test(lines[at]) || QUOTE.test(lines[at]) || startsTable(lines, at);

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));

function parseBlocks(lines: string[], resolve: Resolve, used: Map<string, number>): Block[] {
  const blocks: Block[] = [];
  const inline = (text: string) => parseInline(text, resolve);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i += 1;
      continue;
    }
    if (line.trimStart().startsWith("<!--")) {
      while (i < lines.length && !lines[i].includes("-->")) i += 1;
      i += 1;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const [, indent, mark] = fence;
      const body: string[] = [];
      for (i += 1; i < lines.length && !(lines[i].trim().startsWith(mark) && /^(`+|~+)$/.test(lines[i].trim())); i += 1) {
        body.push(lines[i].replace(new RegExp(`^ {0,${indent.length}}`), ""));
      }
      i += 1;
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const children = inline(heading[2]);
      blocks.push({ type: "heading", level: heading[1].length, id: headingAnchor(plainText(children), used), children });
      i += 1;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ type: "rule" });
      i += 1;
      continue;
    }
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ""));
      blocks.push({ type: "quote", children: parseBlocks(body, resolve, used) });
      continue;
    }
    if (startsTable(lines, i)) {
      const head = cells(line).map(inline);
      const rows: Inline[][][] = [];
      for (i += 2; i < lines.length && lines[i].trim() !== "" && lines[i].includes("|"); i += 1) {
        const row = cells(lines[i]);
        rows.push(head.map((_, column) => inline(row[column] ?? "")));
      }
      blocks.push({ type: "table", head, rows });
      continue;
    }
    const first = ITEM.exec(line);
    if (first) {
      const ordered = /\d/.test(first[2]);
      const items: string[][] = [];
      let tight = true;
      while (i < lines.length) {
        const item = ITEM.exec(lines[i]);
        if (!item || /\d/.test(item[2]) !== ordered || RULE.test(lines[i])) break;
        // The column its words start at: what is indented that far is part
        // of this item.
        const indent = item[1].length + item[2].length + Math.max(1, item[3].length);
        const body = [item[4]];
        let blank = false;
        for (i += 1; i < lines.length; i += 1) {
          const next = lines[i];
          if (next.trim() === "") {
            blank = true;
            body.push("");
          } else if (next.length - next.trimStart().length >= indent) {
            if (blank && !ITEM.test(next.slice(indent))) tight = false;
            blank = false;
            body.push(next.slice(indent));
          } else if (!blank && !interrupts(lines, i)) body.push(next.trimStart());
          else break;
        }
        if (blank && ITEM.test(lines[i] ?? "")) tight = false;
        items.push(body);
      }
      blocks.push({
        type: "list",
        ordered,
        start: ordered ? parseInt(first[2], 10) : 1,
        tight,
        items: items.map((body) => parseBlocks(body, resolve, used)),
      });
      continue;
    }
    const words = [line.trim()];
    for (i += 1; i < lines.length && lines[i].trim() !== "" && !interrupts(lines, i); i += 1) words.push(lines[i].trim());
    blocks.push({ type: "paragraph", children: inline(words.join(" ")) });
  }
  return blocks;
}

// The guide at "file" (its path under docs/) as a tree.
export function parseMarkdown(text: string, file: string): Block[] {
  return parseBlocks(text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n"), (href) => resolveGuideLink(href, file), new Map());
}
