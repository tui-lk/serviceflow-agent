import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Assistant messages use GitHub-flavored Markdown: headings, bold, lists, nested lists,
 * tables, inline code and fenced code blocks. react-markdown renders to React nodes and
 * does not turn raw HTML into markup (no dangerouslySetInnerHTML).
 */
export function MarkdownContent({ content }: { content: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>;
}
