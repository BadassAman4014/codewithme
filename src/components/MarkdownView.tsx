import { Fragment, type ReactNode } from 'react';

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[var(--vscode-fg-strong)]">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <code
          key={idx}
          className="font-mono-code rounded-[2px] border border-[var(--vscode-border)] bg-[var(--vscode-shell)] px-1 py-0.5 text-[12px] text-[var(--vscode-fg-strong)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('*') && token.endsWith('*')) {
      return <em key={idx}>{token.slice(1, -1)}</em>;
    }
    return <Fragment key={idx}>{token}</Fragment>;
  });
}

export function MarkdownView({ source }: { source: string }) {
  const lines = source.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push(
        <pre
          key={`code-${i}`}
          className="font-mono-code my-2 overflow-x-auto rounded-[2px] border border-[var(--vscode-border)] bg-[var(--vscode-shell)] p-3 text-[12px]"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2]);
      if (level === 1) {
        blocks.push(
          <h1
            key={`h1-${i}`}
            className="mb-2 mt-1 border-b border-[var(--vscode-border)] pb-1.5 text-[20px] font-semibold text-[var(--vscode-fg-strong)]"
          >
            {content}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={`h2-${i}`}
            className="mb-1.5 mt-3 text-[16px] font-semibold text-[var(--vscode-fg-strong)]"
          >
            {content}
          </h2>
        );
      } else {
        blocks.push(
          <h3
            key={`h3-${i}`}
            className="mb-1 mt-2 text-[14px] font-semibold text-[var(--vscode-fg-strong)]"
          >
            {content}
          </h3>
        );
      }
      i++;
      continue;
    }

    // Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 list-disc space-y-1 pl-5 text-[13px]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Empty line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Paragraph
    blocks.push(
      <p key={`p-${i}`} className="my-1.5 text-[13px] leading-[1.55] text-[var(--vscode-fg)]">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  if (blocks.length === 0) {
    return (
      <p className="text-[12px] italic text-[var(--vscode-fg-subtle)]">
        Empty markdown cell (double-click to edit).
      </p>
    );
  }

  return <div>{blocks}</div>;
}
