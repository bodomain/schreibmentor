import type { Issue } from "../types";

interface ErrorHighlightProps {
  text: string;
  issues: Issue[];
  activeIssueId?: string;
  onSelectIssue: (issue: Issue) => void;
}

export function ErrorHighlight({ text, issues, activeIssueId, onSelectIssue }: ErrorHighlightProps) {
  if (!text) {
    return <div className="previewEmpty">Live-Vorschau</div>;
  }

  const sorted = [...issues]
    .filter((issue) => issue.start >= 0 && issue.end > issue.start && issue.end <= text.length)
    .sort((a, b) => a.start - b.start);

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  sorted.forEach((issue) => {
    if (issue.start < cursor) {
      return;
    }
    if (issue.start > cursor) {
      nodes.push(<span key={`plain-${cursor}`}>{text.slice(cursor, issue.start)}</span>);
    }
    nodes.push(
      <button
        type="button"
        key={issue.id}
        className={`mark mark-${issue.category} ${activeIssueId === issue.id ? "active" : ""}`}
        title={`${issue.message}: ${issue.explanation}`}
        onClick={() => onSelectIssue(issue)}
      >
        {text.slice(issue.start, issue.end)}
      </button>,
    );
    cursor = issue.end;
  });

  if (cursor < text.length) {
    nodes.push(<span key={`plain-${cursor}`}>{text.slice(cursor)}</span>);
  }

  return <div className="previewText">{nodes}</div>;
}
