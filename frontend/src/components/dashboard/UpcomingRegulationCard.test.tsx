import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { UpcomingRegulationCard } from "./UpcomingRegulationCard";
import type { RegulationInfo } from "../../lib/types";

const catalog = vi.hoisted(() => ({ regulations: [] as RegulationInfo[] }));

vi.mock("../../hooks/useRegulationCatalog", () => ({
  useRegulationCatalog: () => ({ regulations: catalog.regulations }),
}));

vi.mock("../learn/RegulationsModal", () => ({
  RegulationsModal: () => null,
}));

function info(over: Partial<RegulationInfo> = {}): RegulationInfo {
  return {
    id: "regulation-m-d",
    label: "Regulation M-D",
    code: "M-D",
    start_at: "2026-12-02T02:00:00Z",
    end_at: "2027-03-03T01:59:00Z",
    status: "upcoming",
    origin: "official",
    confidence: "high",
    seasons: [],
    active_season: null,
    eligible_count: 3,
    new_species: ["Heatran", "Dondozo", "Tatsugiri"],
    new_megas: ["Mega Heatran"],
    new_items: [],
    new_moves: [],
    sources: [],
    warnings: [],
    roster_status: "provisional",
    ...over,
  };
}

describe("UpcomingRegulationCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T12:00:00Z"));
    catalog.regulations = [info()];
  });

  it("derives the next regulation, countdown, roster and species from the catalog", () => {
    render(<UpcomingRegulationCard current={info({ id: "regulation-m-c", code: "M-C", status: "active" })} />);
    expect(
      screen.getByText("regulations.upcoming_title(code=M-D)"),
    ).toBeInTheDocument();
    // 2 d 14 h left: the headline must match the 02-day counter, not round up.
    expect(
      screen.getByText(/regulations\.upcoming_countdown\(count=2\)/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/regulations\.upcoming_countdown\(count=3\)/),
    ).not.toBeInTheDocument();
    expect(screen.getByText("regulations.roster_provisional")).toBeInTheDocument();
    const countdown = screen.getByRole("timer");
    expect(countdown).toHaveTextContent("02");
    expect(countdown).toHaveTextContent("14");
    expect(countdown).toHaveTextContent("regulations.days_label");
    expect(screen.getByText("Heatran")).toBeInTheDocument();
    expect(screen.getByText("Dondozo")).toBeInTheDocument();
    expect(screen.getByText("Tatsugiri")).toBeInTheDocument();
  });

  it("uses the next catalog entry when M-D is no longer upcoming", () => {
    catalog.regulations = [
      info({
        id: "regulation-m-e",
        code: "M-E",
        start_at: "2027-03-03T02:00:00Z",
        new_species: ["Pikachu"],
        roster_status: "official",
      }),
    ];
    render(<UpcomingRegulationCard />);
    expect(
      screen.getByText("regulations.upcoming_title(code=M-E)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Pikachu")).toBeInTheDocument();
    expect(screen.getByText("regulations.roster_official")).toBeInTheDocument();
  });

  it("switches to hours when less than a day remains", () => {
    vi.setSystemTime(new Date("2026-12-01T20:00:00Z"));
    render(<UpcomingRegulationCard current={info({ id: "regulation-m-c", code: "M-C" })} />);
    expect(
      screen.getByText(/regulations\.upcoming_countdown_hours\(count=6\)/),
    ).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("00");
  });

  it("renders nothing when there is no future regulation", () => {
    catalog.regulations = [info({ start_at: "2026-11-01T02:00:00Z" })];
    const { container } = render(<UpcomingRegulationCard />);
    expect(container).toBeEmptyDOMElement();
  });
});
