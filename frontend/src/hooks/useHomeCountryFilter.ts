import { useCallback, useEffect, useRef, useState } from "react";
import { useUiStore } from "../stores/uiStore";

/**
 * Country filters start on "all". With the automatic filter enabled in
 * Settings they start on the local country instead, but only when the list
 * actually contains data for it (or enough for a ranking view); otherwise they
 * fall back to "all" so the screen is not empty. An explicit user selection is
 * always preserved.
 */
export function useHomeCountryFilter(
  available: string[] = [],
  minHome = 1,
): {
  selected: string[];
  setSelected: (next: string[]) => void;
  homeCountry: string;
} {
  const homeCountry = useUiStore((state) => state.homeCountry);
  const auto = useUiStore((state) => state.autoCountryFilter);
  const [selected, setSelected] = useState<string[]>(() =>
    auto && homeCountry ? [homeCountry] : [],
  );
  const touched = useRef(false);
  const availableKey = available.slice().sort().join(",");

  const choose = useCallback((next: string[]) => {
    touched.current = true;
    setSelected(next);
  }, []);

  useEffect(() => {
    if (touched.current) return;
    const count = available.filter((code) => code === homeCountry).length;
    setSelected(auto && count >= minHome && homeCountry ? [homeCountry] : []);
  }, [availableKey, homeCountry, minHome, auto]); // eslint-disable-line react-hooks/exhaustive-deps

  return { selected, setSelected: choose, homeCountry };
}
