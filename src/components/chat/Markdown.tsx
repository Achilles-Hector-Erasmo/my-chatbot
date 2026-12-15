// Renders a reply's Markdown as React elements (never as an HTML string, so model output can't inject markup).
import { parseBlocks, type Block, type Inline } from "@/lib/markdown";

export function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2 break-words">
      {parseBlocks(text).map((block, i) => (
        <BlockView key={i} block={block} />
      ))}
    </div>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.t) {
    case "p":
      return (
        <p>
          <Inlines nodes={block.c} />
        </p>
      );
    case "h": {
      const Heading = block.level === 1 ? "h3" : "h4"; // the page and chat already use h1/h2
      return (
        <Heading className={`${block.level === 1 ? "text-lg" : "text-base"} font-semibold`}>
          <Inlines nodes={block.c} />
        </Heading>
      );
    }
    case "code":
      return (
        <pre className="overflow-x-auto rounded-lg border bg-surface p-3 font-mono text-sm">
          <code>{block.v}</code>
        </pre>
      );
    case "list":
      return (
        <ul className="space-y-1">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-2" style={{ marginLeft: `${item.depth * 1.25}rem` }}>
              <span aria-hidden={item.marker === "•"} className="shrink-0 text-muted">
                {item.marker}
              </span>
              <span className="min-w-0">
                <Inlines nodes={item.c} />
              </span>
            </li>
          ))}
        </ul>
      );
    case "table":
      return (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} className="border px-2 py-1 text-left font-semibold">
                    <Inlines nodes={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i} className="border px-2 py-1 align-top">
                      <Inlines nodes={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "hr":
      return <hr />; // colour comes from the hairline default in globals.css
  }
}

// Every element in this list needs its own key, or React warns in the console.
function Inlines({ nodes }: { nodes: Inline[] }) {
  return nodes.map((node, i) => {
    switch (node.t) {
      case "text":
        return node.v;
      case "br":
        return <br key={i} />;
      case "code":
        return (
          <code key={i} className="rounded bg-hairline px-1 py-0.5 font-mono text-[0.9em]">
            {node.v}
          </code>
        );
      case "strong":
        return (
          <strong key={i}>
            <Inlines nodes={node.c} />
          </strong>
        );
      case "em":
        return (
          <em key={i}>
            <Inlines nodes={node.c} />
          </em>
        );
      case "link":
        return (
          <a key={i} href={node.href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">
            <Inlines nodes={node.c} />
          </a>
        );
    }
  });
}