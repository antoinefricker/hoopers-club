import type { ReactElement } from 'react';
import Markdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';

/**
 * A text written in markdown. It is untrusted, so: raw HTML is dropped, the output is sanitized,
 * `javascript:` and other unsafe addresses are removed by the default URL transform, and `img`
 * is not rendered (a remote image is a tracking pixel; editors use the gallery).
 */
export function MarkdownView({ data }: { data: unknown }): ReactElement | null {
  const markdown = (data as { markdown?: unknown } | null)?.markdown;
  if (typeof markdown !== 'string') return null;

  return (
    <div className="grid gap-3">
      <Markdown
        skipHtml
        disallowedElements={['img']}
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          // A wide table scrolls inside its own box instead of stretching the page.
          table: ({ node: _node, ...props }) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm" {...props} />
            </div>
          ),
          th: ({ node: _node, ...props }) => (
            <th className="border-b px-3 py-2 font-medium" {...props} />
          ),
          td: ({ node: _node, ...props }) => (
            <td className="border-b px-3 py-2 align-top" {...props} />
          ),
          // eslint-disable-next-line jsx-a11y/anchor-has-content -- the children come with the props.
          a: ({ node: _node, ...props }) => <a {...props} rel="noopener noreferrer" />,
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
