import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MetaMapPoint } from "../../lib/metaMap";

interface Props {
  points: MetaMapPoint[];
  height?: number;
  onSelect?: (species: string) => void;
}

const WIDTH = 840;
const MARGIN = { top: 18, right: 22, bottom: 44, left: 54 };
const SPRITE = 30;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function overlaps(a: Box, b: Box): boolean {
  return !(
    a.right + 3 < b.left ||
    a.left > b.right + 3 ||
    a.bottom + 3 < b.top ||
    a.top > b.bottom + 3
  );
}

/**
 * Meta Map: usage share on a log axis against win rate. A square marks the
 * exact value; sprites move up (and a connector appears) only when they would
 * overlap, mirroring the PokéBase reading without hiding points.
 */
export function MetaMap({ points, height = 420, onSelect }: Props) {
  const { t } = useTranslation();
  const [active, setActive] = useState<string | null>(null);

  const chart = useMemo(() => {
    if (points.length === 0) return null;
    const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
    const plotHeight = height - MARGIN.top - MARGIN.bottom;
    const shares = points.map((point) => Math.max(0.1, point.share));
    const minShare = Math.min(...shares);
    const maxShare = Math.max(...shares);
    const logMin = Math.log10(minShare);
    const logMax = Math.log10(maxShare);
    const pad = Math.max(0.06, (logMax - logMin) * 0.08);
    const xDomain = [logMin - pad, logMax + pad];

    const rates = points.map((point) => point.winRate);
    const rawMin = Math.max(0, Math.min(...rates) - 3);
    const rawMax = Math.min(100, Math.max(...rates) + 3);
    const yDomain =
      rawMax - rawMin < 5
        ? [Math.max(0, rawMin - 2), Math.min(100, rawMax + 2)]
        : [rawMin, rawMax];

    const x = (share: number) =>
      MARGIN.left +
      ((Math.log10(Math.max(0.1, share)) - xDomain[0]) /
        (xDomain[1] - xDomain[0])) *
        plotWidth;
    const y = (rate: number) =>
      MARGIN.top +
      (1 - (rate - yDomain[0]) / (yDomain[1] - yDomain[0])) * plotHeight;

    const xCandidates = [0.5, 1, 2, 5, 10, 20, 30, 50, 70, 100];
    const xTicks = xCandidates.filter(
      (tick) => tick >= minShare && tick <= maxShare,
    );
    if (xTicks.length < 3) {
      xTicks.splice(0, xTicks.length, minShare, maxShare);
    }
    const yTicks = Array.from({ length: 5 }, (_, index) =>
      yDomain[0] + ((yDomain[1] - yDomain[0]) * index) / 4,
    );

    const placed: Box[] = [];
    const nodes = [...points]
      .sort((left, right) => left.share - right.share)
      .map((point) => {
        const px = x(point.share);
        const py = y(point.winRate);
        const centred = Math.max(MARGIN.top, py - SPRITE / 2);
        let spriteTop = centred;
        let box: Box = {
          left: px - SPRITE / 2,
          top: spriteTop,
          right: px + SPRITE / 2,
          bottom: spriteTop + SPRITE,
        };
        let attempts = 0;
        while (placed.some((entry) => overlaps(box, entry)) && attempts < 5) {
          spriteTop = Math.max(MARGIN.top, spriteTop - SPRITE - 6);
          box = {
            left: px - SPRITE / 2,
            top: spriteTop,
            right: px + SPRITE / 2,
            bottom: spriteTop + SPRITE,
          };
          attempts += 1;
        }
        placed.push(box);
        return {
          ...point,
          x: px,
          y: py,
          spriteX: px - SPRITE / 2,
          spriteY: spriteTop,
          connector: spriteTop !== centred,
        };
      });

    return { xTicks, yTicks, x, y, nodes, plotWidth, plotHeight, xDomain, yDomain };
  }, [points, height]);

  if (!chart) {
    return (
      <div
        className="flex min-h-[220px] items-center justify-center rounded-lg border px-4 py-8 text-center text-xs"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--bg-elev-strong)",
          color: "var(--text-dim)",
        }}
      >
        {t("meta_map.empty")}
      </div>
    );
  }

  const { xTicks, yTicks, nodes, plotWidth, plotHeight } = chart;

  return (
    <div data-meta-map>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            {t("meta_map.title")}
          </h3>
          <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("meta_map.subtitle")}
          </p>
        </div>
        <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
          {t("meta_map.method", { count: points.length })}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={t("meta_map.title")}
      >
        {yTicks.map((tick, index) => {
          const py = chart.y(tick);
          return (
            <g key={`y-${index}`}>
              <line
                x1={MARGIN.left}
                x2={MARGIN.left + plotWidth}
                y1={py}
                y2={py}
                stroke="var(--border)"
                strokeDasharray="3 5"
                strokeWidth={1}
              />
              <text
                x={MARGIN.left - 8}
                y={py + 3}
                textAnchor="end"
                style={{ fill: "var(--text-dim)", fontSize: 9 }}
              >
                {tick.toFixed(0)}%
              </text>
            </g>
          );
        })}

        {xTicks.map((tick, index) => {
          const px = chart.x(tick);
          return (
            <g key={`x-${index}`}>
              <line
                x1={px}
                x2={px}
                y1={MARGIN.top}
                y2={MARGIN.top + plotHeight}
                stroke="var(--border)"
                strokeDasharray="3 5"
                strokeWidth={1}
              />
              <text
                x={px}
                y={MARGIN.top + plotHeight + 16}
                textAnchor="middle"
                style={{ fill: "var(--text-dim)", fontSize: 9 }}
              >
                {tick}%
              </text>
            </g>
          );
        })}

        <text
          x={MARGIN.left + plotWidth / 2}
          y={height - 6}
          textAnchor="middle"
          style={{ fill: "var(--text-dim)", fontSize: 10 }}
        >
          {t("meta_map.axis_share")}
        </text>
        <text
          x={14}
          y={MARGIN.top + plotHeight / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${MARGIN.top + plotHeight / 2})`}
          style={{ fill: "var(--text-dim)", fontSize: 10 }}
        >
          {t("meta_map.axis_win")}
        </text>

        {nodes.map((point) => {
          const selected = active === point.species;
          return (
            <g
              key={point.species}
              role={onSelect ? "button" : undefined}
              tabIndex={onSelect ? 0 : undefined}
              onClick={() => onSelect?.(point.species)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect?.(point.species);
                }
              }}
              onMouseEnter={() => setActive(point.species)}
              onMouseLeave={() => setActive((current) => (current === point.species ? null : current))}
              style={{ cursor: onSelect ? "pointer" : "default" }}
            >
              <title>
                {`${point.species} · ${point.share.toFixed(1)}% ${t("meta_map.share_short")} · ${point.winRate.toFixed(1)}% ${t("meta_map.win_short")} · ${t("meta_map.teams", { count: point.teams })}`}
              </title>
              {point.connector && (
                <>
                  <line
                    x1={point.x}
                    x2={point.x}
                    y1={point.y}
                    y2={point.spriteY + SPRITE}
                    stroke="var(--text-dim)"
                    strokeWidth={1}
                  />
                  <rect
                    x={point.x - 2.5}
                    y={point.y - 2.5}
                    width={5}
                    height={5}
                    fill="var(--accent)"
                    stroke="var(--bg-elev)"
                    strokeWidth={1}
                  />
                </>
              )}
              <rect
                x={point.spriteX}
                y={point.spriteY}
                width={SPRITE}
                height={SPRITE}
                rx={7}
                fill="var(--bg-elev-strong)"
                stroke={selected ? "var(--accent)" : "var(--border)"}
                strokeWidth={selected ? 1.4 : 0.8}
              />
              {point.spriteUrl ? (
                <image
                  href={point.spriteUrl}
                  x={point.spriteX + 2}
                  y={point.spriteY + 2}
                  width={SPRITE - 4}
                  height={SPRITE - 4}
                  preserveAspectRatio="xMidYMid meet"
                  style={{ imageRendering: "pixelated" }}
                />
              ) : (
                <text
                  x={point.x}
                  y={point.spriteY + 20}
                  textAnchor="middle"
                  style={{ fill: "var(--text-muted)", fontSize: 11, fontWeight: 700 }}
                >
                  {point.species.slice(0, 2).toUpperCase()}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <p className="mt-1 text-[9px]" style={{ color: "var(--text-dim)" }}>
        {t("meta_map.caption")}
      </p>
    </div>
  );
}
