import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GamePlanNotes } from "./GamePlanNotes";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe("GamePlanNotes", () => {
  it("renders a saved plan as Markdown and edits the source", () => {
    const onChange = vi.fn();
    render(<GamePlanNotes value={"## Leads\n\n**Rillaboom** + Whimsicott"} onChange={onChange} />);
    expect(screen.getByRole("heading", { name: "Leads" })).toBeTruthy();
    expect(screen.getByText("Rillaboom").tagName).toBe("STRONG");
    fireEvent.click(screen.getByText("team_builder.game_plan_edit"));
    const editor = screen.getByLabelText("team_builder.game_plan_title") as HTMLTextAreaElement;
    expect(editor.value).toContain("## Leads");
    fireEvent.change(editor, { target: { value: "nuevo" } });
    expect(onChange).toHaveBeenCalledWith("nuevo");
  });

  it("opens in edit mode when there is no plan yet", () => {
    render(<GamePlanNotes value="" onChange={() => {}} />);
    expect(screen.getByLabelText("team_builder.game_plan_title")).toBeTruthy();
  });
});
