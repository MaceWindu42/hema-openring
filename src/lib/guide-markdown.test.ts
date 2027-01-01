// The guide reader, and the guides themselves: every link a screen or a
// guide makes to another guide has to land on a heading that is there.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDES, GUIDE_BASE } from "./app";
import { headingAnchor, parseInline, parseMarkdown, plainText, resolveGuideLink, type Block, type Inline } from "./guide-markdown";
import { readGuide } from "./server/guides";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, "docs", file), "utf8");
const parsed = GUIDES.map((guide) => ({ guide, blocks: parseMarkdown(read(guide.file), guide.file) }));

const inlinesOf = (block: Block): Inline[][] =>
  block.type === "heading" || block.type === "paragraph"
    ? [block.children]
    : block.type === "table"
      ? [...block.head, ...block.rows.flat()]
      : block.type === "list"
        ? block.items.flat().flatMap(inlinesOf)
        : block.type === "quote"
          ? block.children.flatMap(inlinesOf)
          : [];
const flat = (nodes: Inline[]): Inline[] => nodes.flatMap((node) => ("children" in node ? [node, ...flat(node.children)] : [node]));
const every = (blocks: Block[]) => blocks.flatMap((block) => inlinesOf(block).flatMap(flat));

const anchors = new Map(
  parsed.map(({ guide, blocks }) => [guide.slug, new Set(blocks.flatMap((block) => (block.type === "heading" ? [block.id] : [])))]),
);

const words = (text: string) => parseInline(text, (href) => resolveGuideLink(href, "setup/2-server.md"));

describe("reading markdown", () => {
  it("makes the anchors GitHub makes", () => {
    const used = new Map<string, number>();
    expect(headingAnchor("The secure address (https)", used)).toBe("the-secure-address-https");
    expect(headingAnchor("5. Download and start OpenRing", used)).toBe("5-download-and-start-openring");
    expect(headingAnchor("Pools, then a bracket", used)).toBe("pools-then-a-bracket");
    expect(headingAnchor("Backups", used)).toBe("backups");
    expect(headingAnchor("Backups", used)).toBe("backups-1");
    expect(headingAnchor("Backups", used)).toBe("backups-2");
  });

  it("reads bold, italic, code and links, and keeps the rest as words", () => {
    expect(words("Press **Next** on `a_b *c*` now, _please_.")).toEqual([
      { type: "text", text: "Press " },
      { type: "bold", children: [{ type: "text", text: "Next" }] },
      { type: "text", text: " on " },
      { type: "code", text: "a_b *c*" },
      { type: "text", text: " now, " },
      { type: "italic", children: [{ type: "text", text: "please" }] },
      { type: "text", text: "." },
    ]);
    expect(plainText(words("2 * 3, a_file_name, <name> and \\* a [loose bracket"))).toBe("2 * 3, a_file_name, <name> and * a [loose bracket");
    expect(words("![The ready screen](../screenshots/x.png)")).toEqual([{ type: "text", text: "The ready screen" }]);
  });

  it("makes only safe links", () => {
    expect(resolveGuideLink("3-network.md#the-secure-address-https", "setup/2-server.md")).toEqual({ href: `${GUIDE_BASE}/network#the-secure-address-https`, outside: false });
    expect(resolveGuideLink("../USER-GUIDE.md", "setup/2-server.md")).toEqual({ href: `${GUIDE_BASE}/user-guide`, outside: false });
    expect(resolveGuideLink("#sharing-it", "USER-GUIDE.md")).toEqual({ href: "#sharing-it", outside: false });
    expect(resolveGuideLink("https://etcher.balena.io/", "USER-GUIDE.md")).toEqual({ href: "https://etcher.balena.io/", outside: true });
    expect(resolveGuideLink("PRIVACY.md", "USER-GUIDE.md")?.outside).toBe(true);
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "mailto:a@b.test", "//host.test/x", "/etc/passwd", "../../../../etc/passwd", "file:///c:/x"]) {
      expect(resolveGuideLink(bad, "USER-GUIDE.md"), bad).toBeNull();
    }
    expect(words("[press me](javascript:alert(1))")).toEqual([{ type: "text", text: "press me" }]);
    expect(words("<script>alert(1)</script>")).toEqual([{ type: "text", text: "<script>alert(1)</script>" }]);
  });

  it("reads headings, nested lists, tables, code blocks, quotes and rules", () => {
    const blocks = parseMarkdown(
      ["## Title", "", "1. One", "   - inside", "2. Two", "", "   ```", "   code", "   ```", "3. Three", "", "| a | b |", "| --- | --- |", "| 1 | x \\| y |", "", "> quoted", "", "---"].join("\n"),
      "USER-GUIDE.md",
    );
    expect(blocks.map((block) => block.type)).toEqual(["heading", "list", "table", "quote", "rule"]);
    const list = blocks[1] as Extract<Block, { type: "list" }>;
    expect(list.ordered).toBe(true);
    expect(list.items.map((item) => item.map((block) => block.type))).toEqual([["paragraph", "list"], ["paragraph", "code"], ["paragraph"]]);
    const table = blocks[2] as Extract<Block, { type: "table" }>;
    expect(table.rows[0].map(plainText)).toEqual(["1", "x | y"]);
  });
});

describe("the guides that ship with the server", () => {
  it("are read without leaving marks on the page", () => {
    for (const { guide, blocks } of parsed) {
      expect(blocks[0]?.type, guide.file).toBe("heading");
      const text = every(blocks).flatMap((node) => (node.type === "text" ? [node.text] : []));
      expect(text.filter((item) => /\*\*|\]\(|```|^#{1,6} /.test(item)), guide.file).toEqual([]);
    }
  });

  it("are read by their address only, never by a path", async () => {
    expect((await readGuide("server"))?.title).toBe("2. The server");
    for (const bad of ["nothing", "../package", "..%2F..%2Fpackage", "setup/2-server", "USER-GUIDE.md", ""]) expect(await readGuide(bad), bad).toBeNull();
  });

  it("only link to guides and headings that exist", () => {
    for (const { guide, blocks } of parsed) {
      for (const node of every(blocks)) {
        if (node.type !== "link" || node.outside) continue;
        const [page, anchor] = node.href.split("#", 2);
        const slug = page === "" ? guide.slug : page.replace(`${GUIDE_BASE}/`, "");
        expect(anchors.has(slug), `${guide.file}: ${node.href}`).toBe(true);
        if (anchor) expect(anchors.get(slug), `${guide.file}: ${node.href}`).toContain(anchor);
      }
    }
  });

  it("are all the screens link to, at headings that exist", () => {
    const sources: string[] = [];
    const walk = (folder: string) => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (full.endsWith(".tsx")) sources.push(readFileSync(full, "utf8"));
      }
    };
    walk(path.join(root, "src"));
    const links = sources.flatMap((source) => [
      ...source.matchAll(/<GuideLink\b[^>]*?\bpage="([^"]+)"(?:\s+anchor="([^"]+)")?/g),
      ...source.matchAll(/guide(?:Href|Url)\("([^"]+)"(?:,\s*"([^"]+)")?\)/g),
    ]);
    expect(links.length).toBeGreaterThan(4);
    for (const [, file, anchor] of links) {
      const guide = GUIDES.find((item) => item.file === file);
      expect(guide, file).toBeDefined();
      if (anchor) expect(anchors.get(guide!.slug), `${file}#${anchor}`).toContain(anchor);
    }
  });
});
