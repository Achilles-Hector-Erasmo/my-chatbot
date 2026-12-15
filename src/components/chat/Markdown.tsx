// Renders a reply's Markdown as React elements (never as an HTML string, so model output can't inject markup)
import { parseBlocks, type Block, type Inline } from "@/lib/markdown";

export function Markdown ({ text }: { text: string }) {
    return (
        <div className="space-y-2 break-words">
        {parseBlocks(text).map((block, i) => (
            <BlockView key={i} block={block}/>
        ))}
        </div>
    );
}

function BlockView({ block }: { block: Block }) {
    switch (block.t) {
        case "p":
            return (
                <p>
                    <Inlines nodes={block.c}/>
                </p>
            );
        case "h": {
            const Heading = block.level === 1 ? "h3" : "h4"; // the page and chat already use h1/h2
            return (
                <Heading>
                    <Inlines nodes={block.c}/>
                </Heading>
            );
        }
        case "code":
            return (
                <pre className="overflow-x-auto rounded-lg bg-neutral-100 p-3 font-mono text-sm dark:bg-neutral-900">
                    <code>{block.v}</code>
                </pre>
            );
        case "list":
            return (
                <ul className="space-y-1">
                    {block.items.map((item, i) => (
                        <li key={i} className="flex gap-2" style={{ marginLeft: `${item.depth * 1.25}rem` }}>
                            <span aria-hidden={item.marker === "•"} className="shrink-0 opacity-60">
                                {item.marker}
                            </span>
                            <span>
                                <Inlines nodes={item.c}/>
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
            return <hr className="border neutral-300 dark:border-neutral-700" />;
    }
}

function Inlines({ nodes }: { nodes: Inline[] }) {
    return nodes.map((node, i) => {
        switch (node.t) {
            case "text":
                return node.v;
            case "br":
                return <br key={i} />;
            case "code":
                return (
                    <code>
                        {node.v}
                    </code>
                );
            case "strong":
                return (
                    <strong key={i}>
                        <Inlines nodes={node.c}/>
                    </strong>
                );
            case "em":
                return (
                    <em>
                        <Inlines nodes={node.c}/>
                    </em>
                );
            case "link":
                return (
                    <a 
                        key={i}
                        href={node.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 underline underline-offset-2 dark:text-blue-400"
                    >
                        <Inlines nodes={node.c}/>
                    </a>
                );
        }
    });
}