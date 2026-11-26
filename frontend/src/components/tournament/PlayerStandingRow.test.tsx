import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { PlayerStandingRow } from "./PlayerStandingRow";

type Props = ComponentProps<typeof PlayerStandingRow>;

function renderRow(overrides: Partial<Props> = {}) {
  const onToggle = vi.fn();
  const view = render(
    <table>
      <tbody>
        <PlayerStandingRow
          place={1}
          country="CL"
          name="Felipe"
          record="8-1"
          expanded={false}
          canExpand
          onToggle={onToggle}
          {...overrides}
        />
      </tbody>
    </table>,
  );
  return { onToggle, view };
}

function row(): HTMLTableRowElement {
  const element = screen.getByText("Felipe").closest("tr");
  if (!element) throw new Error("row not found");
  return element as HTMLTableRowElement;
}

describe("PlayerStandingRow", () => {
  it("toggles from any cell of the row", () => {
    const { onToggle } = renderRow();
    fireEvent.click(screen.getByText("8-1"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("toggles with Enter and Space", () => {
    const { onToggle } = renderRow();
    fireEvent.keyDown(row(), { key: "Enter" });
    fireEvent.keyDown(row(), { key: " " });
    expect(onToggle).toHaveBeenCalledTimes(2);
  });

  it("toggles exactly once when the chevron is clicked", () => {
    const { onToggle } = renderRow();
    const chevron = row().querySelector("button");
    expect(chevron).not.toBeNull();
    fireEvent.click(chevron as HTMLButtonElement);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("is focusable and announces its state", () => {
    renderRow({ expanded: true });
    expect(row().tabIndex).toBe(0);
    expect(row().getAttribute("aria-expanded")).toBe("true");
  });

  it("stays inert when there is nothing to expand", () => {
    const { onToggle } = renderRow({ canExpand: false });
    fireEvent.click(screen.getByText("8-1"));
    fireEvent.keyDown(row(), { key: "Enter" });
    expect(onToggle).not.toHaveBeenCalled();
    expect(row().hasAttribute("aria-disabled")).toBe(true);
    expect(row().tabIndex).toBe(-1);
    expect(row().querySelector("button")?.disabled).toBe(true);
  });
});
