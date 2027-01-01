"use client";

// One guide, read on this server so it works with no internet: its title,
// what is on the page, then the words. The words come as a tree (see
// src/lib/guide-markdown.ts), so nothing in a guide is ever run as HTML.
import { Fragment, useEffect } from "react";
import { plainText, type Block, type Inline } from "@/lib/guide-markdown";
import type { DeskData } from "@/lib/server/desk";
import type { GuideDocument } from "@/lib/server/guides";
import { ButtonLink, Disclosure, PageHeader } from "../ui/parts";
import { PrintButton } from "../ui/PrintButton";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";

const LINK = "underline underline-offset-4 hover:text-white";

function Words({ nodes }: { nodes: Inline[] }) {
  return nodes.map((node, index) => {
    if (node.type === "text") return <Fragment key={index}>{node.text}</Fragment>;
    if (node.type === "code")
      return (
        <code key={index} className="rounded bg-raised px-1 font-mono text-[0.9em]">
          {node.text}
        </code>
      );
    if (node.type === "bold")
      return (
        <strong key={index} className="font-semibold text-white">
          <Words nodes={node.children} />
        </strong>
      );
    if (node.type === "italic")
      return (
        <em key={index}>
          <Words nodes={node.children} />
        </em>
      );
    return node.outside ? (
      <a key={index} className={LINK} href={node.href} target="_blank" rel="noreferrer">
        <Words nodes={node.children} />
        <span className="text-sm text-soft"> (needs the internet)</span>
      </a>
    ) : (
      <a key={index} className={LINK} href={node.href}>
        <Words nodes={node.children} />
      </a>
    );
  });
}

const HEADING = ["", "text-3xl", "mt-5 border-t border-line pt-4 text-2xl", "mt-3 text-xl", "mt-2 text-lg", "text-base", "text-base"];

function Blocks({ blocks, tight = false }: { blocks: Block[]; tight?: boolean }) {
  return blocks.map((block, index) => {
    if (block.type === "heading") {
      const Tag = `h${Math.min(6, Math.max(2, block.level))}` as "h2" | "h3" | "h4" | "h5" | "h6";
      return (
        <Tag key={index} id={block.id} className={`scroll-mt-20 font-bold ${HEADING[block.level]}`}>
          <Words nodes={block.children} />
        </Tag>
      );
    }
    if (block.type === "paragraph")
      return tight ? (
        <span key={index} className="block">
          <Words nodes={block.children} />
        </span>
      ) : (
        <p key={index}>
          <Words nodes={block.children} />
        </p>
      );
    if (block.type === "code")
      return (
        <pre key={index} tabIndex={0} className="max-w-full overflow-x-auto rounded-xl border border-line bg-ink p-3 text-sm print:whitespace-pre-wrap">
          <code>{block.text}</code>
        </pre>
      );
    if (block.type === "rule") return <hr key={index} className="border-line" />;
    if (block.type === "quote")
      return (
        <blockquote key={index} className="flex flex-col gap-3 border-l-4 border-line pl-4 text-soft">
          <Blocks blocks={block.children} />
        </blockquote>
      );
    if (block.type === "list") {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag key={index} start={block.ordered ? block.start : undefined} className={`flex flex-col pl-6 ${block.ordered ? "list-decimal" : "list-disc"} ${block.tight ? "gap-1" : "gap-3"}`}>
          {block.items.map((item, at) => (
            <li key={at}>
              <div className="flex flex-col gap-2">
                <Blocks blocks={item} tight={block.tight} />
              </div>
            </li>
          ))}
        </Tag>
      );
    }
    // A wide table scrolls inside its own box, never the page.
    return (
      <div key={index} tabIndex={0} className="max-w-full overflow-x-auto rounded-xl border border-line print:overflow-visible">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr>
              {block.head.map((cell, at) => (
                <th key={at} className="min-w-32 border-b border-line bg-raised px-3 py-2 align-top font-semibold">
                  <Words nodes={cell} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, at) => (
              <tr key={at} className="border-b border-line last:border-b-0">
                {row.map((cell, column) => (
                  <td key={column} className="min-w-32 px-3 py-2 align-top">
                    <Words nodes={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  });
}

export function GuidePage({ initial: data, document: guide }: { initial: DeskData; document: GuideDocument }) {
  // A link straight to a part of a guide: go there once the page is up.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) window.document.getElementById(id)?.scrollIntoView();
  }, []);
  const headings = guide.blocks.filter((block) => block.type === "heading" && block.level <= 3) as Extract<Block, { type: "heading" }>[];
  // A long guide lists its main parts only.
  const contents = headings.length > 24 ? headings.filter((heading) => heading.level === 2) : headings;
  return (
    <DeskShell page="help" crumb={guide.guide.title} dayTitle={deskDayTitle(data)} eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} helper={data.helper}>
      <div id={guide.titleId ?? undefined} className="print-sheet">
        <PageHeader
          title={guide.title}
          actions={
            <div className="flex flex-wrap gap-2 print:hidden">
              <ButtonLink href="/desk/help">Back to help</ButtonLink>
              <PrintButton />
            </div>
          }
        />
      </div>
      {contents.length > 1 && (
        <nav aria-label="On this page" className="print:hidden" data-guide-contents>
          <Disclosure title="On this page" open={contents.length <= 10} bodyClassName="px-4 pb-3">
            <ul className="grid gap-x-6 md:grid-cols-2">
              {contents.map((heading) => (
                <li key={heading.id} className={heading.level === 3 ? "pl-4" : ""}>
                  <a className={`flex min-h-12 items-center ${LINK}`} href={`#${heading.id}`}>
                    {plainText(heading.children)}
                  </a>
                </li>
              ))}
            </ul>
          </Disclosure>
        </nav>
      )}
      <article className="print-sheet flex min-w-0 max-w-3xl flex-col gap-3 break-words text-base leading-relaxed" data-guide-document={guide.guide.slug}>
        <Blocks blocks={guide.blocks} />
      </article>
      <p className="print:hidden">
        <ButtonLink href="/desk/help">Back to help</ButtonLink>
      </p>
    </DeskShell>
  );
}
