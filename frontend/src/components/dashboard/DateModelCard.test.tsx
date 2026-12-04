import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DateModelCard } from "./DateModelCard";
import type { RegulationInfo } from "../../lib/types";

function info(over: Partial<RegulationInfo> = {}): RegulationInfo {
  return {
    id: "regulation-m-c",
    label: "Regulation M-C",
    code: "M-C",
    start_at: "2026-09-09T02:00:00Z",
    end_at: "2026-12-02T01:59:00Z",
    status: "active",
    origin: "official",
    confidence: "high",
    seasons: [
      {
        name: "M-8",
        start_at: "2026-11-04T02:00:00Z",
        end_at: "2026-12-02T01:59:00Z",
        active: true,
      },
    ],
    active_season: null,
    eligible_count: 262,
    new_species: [],
    new_megas: [],
    new_items: [],
    new_moves: [],
    sources: [],
    warnings: [],
    roster_status: "official",
    ...over,
  };
}

function renderCard(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("DateModelCard", () => {
  it("shows the three labeled ranges", () => {
    renderCard(
      <DateModelCard
        info={info()}
        dataRange={{ from: "2026-11-04", to: "2026-11-20" }}
      />,
    );
    expect(screen.getByText("dates.regulation")).toBeInTheDocument();
    expect(screen.getByText("dates.season")).toBeInTheDocument();
    expect(screen.getByText("dates.data")).toBeInTheDocument();
  });

  it("puts the raw UTC range in the data row title", () => {
    renderCard(
      <DateModelCard
        info={info()}
        dataRange={{ from: "2026-11-04", to: "2026-11-20" }}
      />,
    );
    const row = screen.getByText("dates.data").closest("[title]");
    expect(row).not.toBeNull();
    expect(row!.getAttribute("title")).toContain("2026-11-04");
    expect(row!.getAttribute("title")).toContain("2026-11-20");
    expect(row!.getAttribute("title")).toContain("UTC");
  });

  it("says there is no data when the range is null", () => {
    renderCard(<DateModelCard info={info()} dataRange={null} />);
    expect(screen.getByText("dates.none")).toBeInTheDocument();
  });

  it("never shows future data days when the season ends in the future", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-24T12:00:00Z"));
    renderCard(
      <DateModelCard
        info={info()}
        dataRange={{ from: "2026-11-04", to: "2026-12-01" }}
      />,
    );
    const row = screen.getByText("dates.data").closest("[title]");
    expect(row!.getAttribute("title")).toContain("2026-11-24");
    expect(row!.getAttribute("title")).not.toContain("2026-12-01");
  });

  it("marks an ongoing regulation end instead of a fake date", () => {
    renderCard(
      <DateModelCard
        info={info({ end_at: null, seasons: [], active_season: null })}
        dataRange={null}
      />,
    );
    expect(screen.getByText("feed.ongoing")).toBeInTheDocument();
    expect(screen.getByText("feed.no_season")).toBeInTheDocument();
  });

  it("renders both variants", () => {
    const full = renderCard(
      <DateModelCard info={info()} dataRange={null} variant="full" />,
    );
    expect(
      full.container.querySelector('[data-date-model="full"]'),
    ).not.toBeNull();
    full.unmount();
    const compact = renderCard(
      <DateModelCard info={info()} dataRange={null} variant="compact" />,
    );
    expect(
      compact.container.querySelector('[data-date-model="compact"]'),
    ).not.toBeNull();
  });
});
