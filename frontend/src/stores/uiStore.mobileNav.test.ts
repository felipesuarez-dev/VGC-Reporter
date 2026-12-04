import { describe, expect, it } from "vitest";
import { useUiStore } from "./uiStore";

type State = ReturnType<typeof useUiStore.getState>;

const migrate = useUiStore.persist.getOptions().migrate as (
  persisted: unknown,
  version: number,
) => State;

describe("mobile navigation placement", () => {
  it("moves a disabled floating dock into the titlebar", () => {
    expect(migrate({ mobileNavEnabled: false }, 21).mobileNavPlacement).toBe(
      "titlebar",
    );
  });

  it("keeps the free placement", () => {
    expect(
      migrate({ mobileNavEnabled: true, mobileNavPlacement: "free" }, 21)
        .mobileNavPlacement,
    ).toBe("free");
  });

  it("maps the old fixed placement to the bottom dock", () => {
    expect(
      migrate({ mobileNavPlacement: "fixed" }, 21).mobileNavPlacement,
    ).toBe("bottom");
  });

  it("defaults the scale to 100 and clamps a persisted value", () => {
    expect(migrate({}, 21).mobileNavScale).toBe(100);
    expect(migrate({ mobileNavScale: 150 }, 22).mobileNavScale).toBe(120);
    expect(migrate({ mobileNavScale: 85 }, 22).mobileNavScale).toBe(90);
  });

  it("clamps the setter", () => {
    useUiStore.getState().setMobileNavScale(85);
    expect(useUiStore.getState().mobileNavScale).toBe(90);
    useUiStore.getState().setMobileNavScale(200);
    expect(useUiStore.getState().mobileNavScale).toBe(120);
  });
});
