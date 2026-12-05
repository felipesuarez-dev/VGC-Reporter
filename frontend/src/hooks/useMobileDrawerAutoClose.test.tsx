import { act, render } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { useUiStore } from "../stores/uiStore";
import { useMobileDrawerAutoClose } from "./useMobileDrawerAutoClose";

let go: (path: string) => void = () => {};

function Harness({ isMobile }: { isMobile: boolean }) {
  useMobileDrawerAutoClose(isMobile);
  const navigate = useNavigate();
  go = (path) => navigate(path);
  return null;
}

function mount(isMobile: boolean) {
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Harness isMobile={isMobile} />
    </MemoryRouter>,
  );
}

describe("useMobileDrawerAutoClose", () => {
  beforeEach(() => {
    act(() => useUiStore.getState().setSidebarCollapsed(false));
  });

  it("closes the mobile drawer when the route changes (Docs button)", () => {
    mount(true);
    act(() => useUiStore.getState().setSidebarCollapsed(false));
    act(() => go("/docs"));
    expect(useUiStore.getState().sidebarCollapsed).toBe(true);
  });

  it("keeps the desktop sidebar as the user left it", () => {
    mount(false);
    act(() => go("/docs"));
    expect(useUiStore.getState().sidebarCollapsed).toBe(false);
  });
});
