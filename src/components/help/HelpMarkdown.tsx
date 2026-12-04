import Link from "next/link";
import type { Block, Inline } from "@/lib/help/markdown";
import { focusRing } from "@/components/ui/focus";

const link = `rounded-sm text-accent underline underline-offset-4 hover:opacity-80 ${focusRing}`;

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        if (n.type === "text") return <span key={i}>{n.text}</span>;
        if (n.type === "strong") return <strong key={i} className="font-semibold text-text"><Inlines nodes={n.children} /></strong>;
        if (n.type === "code") return <code key={i} className="rounded-sm bg-surface px-1.5 py-0.5 font-mono text-[0.9em] text-text">{n.text}</code>;
        if (n.href.startsWith("/")) return <Link key={i} href={n.href} className={link}><Inlines nodes={n.children} /></Link>;
        return (
          <a key={i} href={n.href} className={link} rel="noopener noreferrer" target={n.href.startsWith("https://") ? "_blank" : undefined}>
            <Inlines nodes={n.children} />
          </a>
        );
      })}
    </>
  );
}

/** An article body. Every node is a React element, so nothing in an article is ever inserted as HTML. */
export function HelpMarkdown({ blocks }: { blocks: Block[] }) {
  return (
    <div className="text-base text-text">
      {blocks.map((b, i) => {
        if (b.type === "heading") {
          return b.level === 2 ? (
            <h2 key={i} id={b.id} className="mt-10 scroll-mt-24 font-display text-xl text-text first:mt-0">{b.text}</h2>
          ) : (
            <h3 key={i} id={b.id} className="mt-6 scroll-mt-24 text-lg font-semibold text-text">{b.text}</h3>
          );
        }
        if (b.type === "paragraph") return <p key={i} className="mt-3 leading-relaxed"><Inlines nodes={b.children} /></p>;
        if (b.type === "tip") {
          return (
            <p key={i} className="mt-4 rounded-md border-l-4 border-highlight bg-surface px-4 py-3 leading-relaxed">
              <Inlines nodes={b.children} />
            </p>
          );
        }
        const List = b.ordered ? "ol" : "ul";
        return (
          <List key={i} className={`mt-3 space-y-2 pl-6 leading-relaxed ${b.ordered ? "list-decimal" : "list-disc"} marker:text-text-muted`}>
            {b.items.map((item, j) => (
              <li key={j} className="pl-1"><Inlines nodes={item} /></li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
