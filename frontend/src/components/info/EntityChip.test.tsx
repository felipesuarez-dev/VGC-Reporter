import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("../../lib/ipc", () => ({
  ipc: new Proxy({}, { get: () => () => new Promise(() => undefined) }),
}));

import { EntityChip } from "./EntityChip";
import { useMoveDetailStore } from "../../stores/entityDetailStore";

function renderChip(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("EntityChip", () => {
  it("opens the move detail when tapped (0.10.0: links from the Pokémon detail)", () => {
    const parent = vi.fn();
    renderChip(
      <div onClick={parent}>
        <EntityChip kind="move" name="Grassy Glide" />
      </div>,
    );
    fireEvent.click(screen.getByTestId("entity-link-move"));
    expect(useMoveDetailStore.getState().name).toBe("Grassy Glide");
    expect(parent).not.toHaveBeenCalled();
    useMoveDetailStore.getState().close();
  });

  it("can render as plain text", () => {
    renderChip(<EntityChip kind="move" name="Protect" linked={false} />);
    expect(screen.queryByTestId("entity-link-move")).toBeNull();
  });
});
