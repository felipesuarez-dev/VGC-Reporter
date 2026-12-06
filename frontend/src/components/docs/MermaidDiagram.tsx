import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";

/**
 * Mermaid diagrams are rendered locally, with the current theme tokens. The
 * library is loaded on demand so the rest of the app does not pay for it.
 */

let loader: Promise<typeof import("mermaid")> | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();

function loadMermaid() {
  if (!loader) loader = import("mermaid");
  return loader;
}

/**
 * Mermaid config and the temporary render container are global. Render one
 * diagram at a time so two diagrams mounting together cannot race each other.
 */
function enqueueRender(
  mermaid: Awaited<typeof import("mermaid")>["default"],
  id: string,
  code: string,
) {
  const task = renderQueue.then(() => mermaid.render(id, code));
  renderQueue = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

function token(name: string): string {
  if (typeof window === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function isDarkColor(value: string): boolean {
  const match = value.trim().match(/^#([0-9a-f]{6})$/i);
  if (!match) return true;
  const number = Number.parseInt(match[1], 16);
  const red = (number >> 16) & 255;
  const green = (number >> 8) & 255;
  const blue = number & 255;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 128;
}

function themeVariables() {
  const background = token("--bg") || "#0b0a14";
  const elevated = token("--bg-elev") || "#14132a";
  const strong = token("--bg-elev-strong") || "#1c1a35";
  const border = token("--border") || "#2a2543";
  const text = token("--text") || "#e6e2ff";
  const muted = token("--text-muted") || "#948dba";
  const dim = token("--text-dim") || "#6b648b";
  const accent = token("--accent") || "#8b5cf6";
  const accentSoft = token("--accent-soft") || "rgba(139, 92, 246, 0.2)";

  return {
    darkMode: isDarkColor(background),
    background,
    primaryColor: strong,
    primaryTextColor: text,
    primaryBorderColor: accent,
    secondaryColor: elevated,
    secondaryTextColor: text,
    secondaryBorderColor: border,
    tertiaryColor: background,
    tertiaryTextColor: text,
    tertiaryBorderColor: border,
    lineColor: dim,
    textColor: text,
    mainBkg: strong,
    nodeBorder: accent,
    nodeTextColor: text,
    clusterBkg: elevated,
    clusterBorder: border,
    titleColor: text,
    edgeLabelBackground: elevated,
    actorBkg: strong,
    actorBorder: accent,
    actorTextColor: text,
    actorLineColor: dim,
    signalColor: muted,
    signalTextColor: text,
    labelBoxBkgColor: elevated,
    labelBoxBorderColor: border,
    labelTextColor: text,
    loopTextColor: text,
    noteBkgColor: accentSoft,
    noteBorderColor: accent,
    noteTextColor: text,
    activationBkgColor: accentSoft,
    activationBorderColor: accent,
    // The numbered circles are filled with the line colour; without this the
    // numbers took that same colour after a theme switch and vanished.
    sequenceNumberColor: background,
  };
}

export function MermaidDiagram({ code }: { code: string }) {
  const { t } = useTranslation();
  const reactId = useId();
  const baseId = `mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [svg, setSvg] = useState("");
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [themeVersion, setThemeVersion] = useState(0);
  const themeClassRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const readThemeClass = () => {
      const next =
        Array.from(root.classList).find((name) => name.startsWith("theme-")) ??
        "system";
      if (themeClassRef.current === null) {
        themeClassRef.current = next;
        return;
      }
      if (next === themeClassRef.current) return;
      themeClassRef.current = next;
      setThemeVersion((value) => value + 1);
    };
    readThemeClass();
    const observer = new MutationObserver(readThemeClass);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;

    // jsdom cannot measure SVG text; keep the readable source in tests.
    if (import.meta.env.MODE === "test") {
      setFailed(true);
      return;
    }

    setSvg("");
    setFailed(false);
    void (async () => {
      try {
        const module = await loadMermaid();
        const mermaid = module.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          fontFamily: "inherit",
          themeVariables: themeVariables(),
          flowchart: {
            curve: "basis",
            padding: 14,
            nodeSpacing: 34,
            rankSpacing: 38,
            htmlLabels: true,
          },
          sequence: {
            useMaxWidth: true,
            wrap: true,
            actorMargin: 42,
            mirrorActors: false,
            actorFontSize: 13,
            messageFontSize: 12,
            noteFontSize: 12,
          },
        });
        const result = await enqueueRender(
          mermaid,
          `${baseId}-${themeVersion}-${retry}`,
          code,
        );
        if (!cancelled) setSvg(result.svg);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [baseId, code, retry, themeVersion]);

  if (failed) {
    return (
      <div className="doc-mermaid doc-mermaid--error">
        <AlertTriangle size={16} style={{ color: "var(--warning)" }} />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold" style={{ color: "var(--text)" }}>
            {t("docs.diagram_error")}
          </p>
          <button
            type="button"
            className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold hover:underline"
            style={{ color: "var(--accent)" }}
            onClick={() => {
              setFailed(false);
              setSvg("");
              setRetry((value) => value + 1);
            }}
          >
            <RefreshCw size={10} />
            {t("docs.diagram_retry")}
          </button>
        </div>
      </div>
    );
  }

  if (!svg) {
    return (
      <div className="doc-mermaid doc-mermaid--loading" aria-busy="true">
        <Loader2
          size={18}
          className="animate-spin"
          style={{ color: "var(--accent)" }}
        />
        <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
          {t("docs.diagram_loading")}
        </span>
      </div>
    );
  }

  const naturalWidth = svgNaturalWidth(svg);
  return (
    <div
      className="doc-mermaid"
      // On phones the diagram keeps its own width and scrolls sideways;
      // shrunk to 360 px its labels were unreadable.
      style={naturalWidth ? ({ "--mermaid-w": `${naturalWidth}px` } as CSSProperties) : undefined}
      // Mermaid sanitizes the SVG with securityLevel: "strict".
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** Width the diagram was laid out at, from the SVG's viewBox. */
export function svgNaturalWidth(svg: string): number | null {
  const match = svg.match(/viewBox="[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+[\d.]+"/);
  const width = match ? Number.parseFloat(match[1]) : Number.NaN;
  return Number.isFinite(width) && width > 0 ? Math.round(width) : null;
}
