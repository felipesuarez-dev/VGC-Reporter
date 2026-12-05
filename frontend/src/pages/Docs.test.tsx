import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Docs } from "./Docs";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/docs/*" element={<Docs />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Docs", () => {
  it("renders the documentation home", () => {
    renderAt("/docs");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "docs.hero_title",
    );
    expect(screen.getAllByText("docs.user_guide").length).toBeGreaterThan(0);
  });

  it("renders a technical page from the real Markdown", () => {
    renderAt("/docs/tecnica/backend/architecture");
    expect(
      screen.getByRole("heading", { level: 1, name: /Backend .* Arquitectura/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Capas" }),
    ).toBeInTheDocument();
  });

  it("renders the changelog timeline", () => {
    renderAt("/docs/changelog");
    expect(
      screen.getByRole("heading", { level: 2, name: "v0.8.0" }),
    ).toBeInTheDocument();
  });

  it("closes the mobile docs drawer with Escape (Android back path)", () => {
    renderAt("/docs");
    fireEvent.click(screen.getByRole("button", { name: "docs.menu" }));
    expect(screen.getByTestId("docs-mobile-nav")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("docs-mobile-nav")).not.toBeInTheDocument();
  });
});
