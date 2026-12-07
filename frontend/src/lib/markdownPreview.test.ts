import { describe, expect, it } from "vitest";
import { markdownPreview } from "./markdownPreview";

describe("markdownPreview", () => {
  it("keeps the words and drops the syntax", () => {
    const text = "## Leads\n\n- **Rillaboom** + *Whimsicott*\n\n| A | B |\n|---|---|\n| x | y |";
    expect(markdownPreview(text)).toBe("Leads · Rillaboom + Whimsicott · A B · x y");
  });
});
