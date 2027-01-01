// Reads one of the guides that ship with the server, for the desk's Help.
// Only the files listed in GUIDES are ever read: the address picks one from
// that list and never becomes part of a file path.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { GUIDES, type Guide } from "@/lib/app";
import { parseMarkdown, plainText, type Block } from "@/lib/guide-markdown";

export interface GuideDocument {
  guide: Guide;
  // The guide's own first heading, and everything after it.
  title: string;
  titleId: string | null;
  blocks: Block[];
}

export async function readGuide(slug: string): Promise<GuideDocument | null> {
  const guide = GUIDES.find((item) => item.slug === slug);
  if (!guide) return null;
  // The server runs in the folder holding docs/: the project's in
  // development, the built server's own otherwise.
  const text = await readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "docs", guide.file), "utf8");
  const blocks = parseMarkdown(text, guide.file);
  const first = blocks[0];
  const titled = first?.type === "heading" && first.level === 1;
  return {
    guide,
    title: titled ? plainText(first.children) : guide.title,
    titleId: titled ? first.id : null,
    blocks: titled ? blocks.slice(1) : blocks,
  };
}
