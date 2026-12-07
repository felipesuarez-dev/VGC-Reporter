import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Markdown with GitHub tables, styled like the Coach's answers. */
export function MarkdownText({ text, className = "" }: { text: string; className?: string }) {
  return (
    <div className={`coach-markdown ${className}`.trim()}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}
