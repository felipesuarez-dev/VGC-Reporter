import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { TabPanels } from "./TabPanels";
import { useViewTabsStore } from "../../stores/viewTabsStore";

function Probe({ label }: { label: string }) {
  const [count, setCount] = useState(0);
  return (
    <div>
      <span>{`${label}:${count}`}</span>
      <button type="button" onClick={() => setCount((value) => value + 1)}>
        {`inc-${label}`}
      </button>
    </div>
  );
}

const routes: RouteObject[] = [
  { path: "a", element: <Probe label="A" /> },
  { path: "b", element: <Probe label="B" /> },
];

function renderShell(entry: string) {
  const router = createMemoryRouter(
    [{ path: "/", element: <TabPanels routes={routes} />, children: routes }],
    { initialEntries: [entry] },
  );
  return render(<RouterProvider router={router} />);
}

/** Creates two tabs and returns their ids (A first, B active). */
function seedTabs(): { idA: string; idB: string } {
  let idA = "";
  let idB = "";
  act(() => {
    idA = useViewTabsStore.getState().createTab("/a", "nav.a");
    idB = useViewTabsStore.getState().createTab("/b", "nav.b");
  });
  return { idA, idB };
}

function panel(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tab-id="${id}"]`);
}

function panels(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-tab-id]"));
}

describe("TabPanels", () => {
  beforeEach(() => {
    useViewTabsStore.setState({ views: [], activeId: null });
  });

  it("mounts one panel per tab and hides the inactive ones", () => {
    const { idB } = seedTabs();
    renderShell("/b");

    expect(panels()).toHaveLength(2);
    const visible = panels().filter((element) => !element.hasAttribute("hidden"));
    expect(visible).toHaveLength(1);
    expect(visible[0].dataset.tabId).toBe(idB);
    expect(visible[0].textContent).toContain("B:0");
  });

  it("keeps local state when switching tabs", () => {
    const { idA } = seedTabs();
    renderShell("/b");

    fireEvent.click(screen.getByText("inc-A"));
    fireEvent.click(screen.getByText("inc-A"));
    expect(screen.getByText("A:2")).toBeTruthy();

    act(() => {
      useViewTabsStore.getState().activate(idA);
    });

    expect(panel(idA)?.hasAttribute("hidden")).toBe(false);
    expect(panel(idA)?.textContent).toContain("A:2");
  });

  it("unmounts only the closed tab", () => {
    const { idA } = seedTabs();
    renderShell("/b");
    expect(screen.getByText("A:0")).toBeTruthy();

    act(() => {
      useViewTabsStore.getState().close(idA);
    });

    expect(panel(idA)).toBeNull();
    expect(panels()).toHaveLength(1);
    expect(screen.getByText("B:0")).toBeTruthy();
  });

  it("falls back to the router outlet when there are no tabs", () => {
    renderShell("/a");
    expect(panels()).toHaveLength(0);
    expect(screen.getByText("A:0")).toBeTruthy();
  });
});
