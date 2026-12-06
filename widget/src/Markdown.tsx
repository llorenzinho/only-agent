import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Same-page anchors (#projects) navigate in place; anything else opens a new tab.
const components: Components = {
  a: ({ node: _node, href, ...props }) =>
    href?.startsWith('#') ? <a href={href} {...props} /> : <a href={href} target="_blank" rel="noopener noreferrer" {...props} />,
};

/** Agent text is untrusted: react-markdown builds elements (no innerHTML), skips raw HTML and strips javascript: URLs. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="oa-md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
