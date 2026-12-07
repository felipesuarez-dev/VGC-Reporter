/**
 * One-line preview of a Markdown text: drops headings, emphasis, code marks,
 * links' targets and table rules so a card shows words, not syntax.
 */
export function markdownPreview(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/^\s*\|?\s*:?-{3,}/.test(line))
    .map((line) =>
      line
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/, "")
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/[*_`~]+/g, "")
        .replace(/\|/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join(" · ")
    .replace(/\s{2,}/g, " ");
}
