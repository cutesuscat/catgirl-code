import { describe, expect, it } from "vite-plus/test";

import {
  CAT_PET_CARD_WIDTH,
  EMPTY_CAT_PET_POSITIONS,
  catPetBaseSize,
  catPetDisplayKey,
  forgetCatPetPosition,
  layoutCatPetWindow,
  rememberCatPetPosition,
  resolveCatPetPosition,
  type CatPetDisplay,
} from "./catPetPosition.ts";

const display = (id: number, x: number, label = "", width = 1440, height = 900): CatPetDisplay => ({
  id,
  label,
  scaleFactor: 2,
  bounds: { x, y: 0, width, height },
  workArea: { x, y: 25, width, height: height - 25 - 70 },
});
const laptop = display(1, 0, "Built-in Retina Display");
const monitor = display(2, 1440, "", 2560, 1440);
const size = { width: 128, height: 139 };

describe("resolveCatPetPosition", () => {
  it("starts in the bottom-right corner of the primary work area", () => {
    expect(resolveCatPetPosition(EMPTY_CAT_PET_POSITIONS, [laptop], laptop, size)).toEqual({
      x: 1440 - 128 - 24,
      y: 25 + 805 - 139 - 24,
    });
  });

  it("restores a dropped spot on the display it was dropped on", () => {
    const { saved, clamped } = rememberCatPetPosition(
      EMPTY_CAT_PET_POSITIONS,
      { x: 2000, y: 300, ...size },
      [laptop, monitor],
    );
    expect(saved.lastDisplayKey).toBe(catPetDisplayKey(monitor));
    expect(clamped).toEqual({ x: 2000, y: 300 });
    expect(resolveCatPetPosition(saved, [laptop, monitor], laptop, size)).toEqual({
      x: 2000,
      y: 300,
    });
  });

  it("falls back to the primary display when that display is gone, and scales with resolution", () => {
    const onLaptop = rememberCatPetPosition(EMPTY_CAT_PET_POSITIONS, { x: 100, y: 100, ...size }, [
      laptop,
      monitor,
    ]).saved;
    const onMonitor = rememberCatPetPosition(onLaptop, { x: 3000, y: 900, ...size }, [
      laptop,
      monitor,
    ]).saved;
    expect(resolveCatPetPosition(onMonitor, [laptop], laptop, size)).toEqual({ x: 100, y: 100 });
    const bigger = display(1, 0, "Built-in Retina Display", 2880, 1800);
    const moved = resolveCatPetPosition(onLaptop, [bigger], bigger, size);
    expect(moved.x).toBeGreaterThan(100);
  });

  it("clamps a drop that hangs off the work area", () => {
    const { clamped } = rememberCatPetPosition(
      EMPTY_CAT_PET_POSITIONS,
      { x: 1400, y: 880, ...size },
      [laptop],
    );
    expect(clamped).toEqual({ x: 1440 - 128, y: 25 + 805 - 139 });
  });

  it("names unlabelled displays by size and scale, and forgets a spot", () => {
    expect(catPetDisplayKey(monitor)).toBe("2560x1440@2");
    const { saved } = rememberCatPetPosition(EMPTY_CAT_PET_POSITIONS, { x: 10, y: 40, ...size }, [
      laptop,
    ]);
    expect(forgetCatPetPosition(saved, catPetDisplayKey(laptop)).spots).toEqual({});
  });
});

describe("layoutCatPetWindow", () => {
  const area = laptop.workArea;
  const base = (x: number, y: number) => ({ x, y, ...catPetBaseSize(size) });
  const list = { width: CAT_PET_CARD_WIDTH, height: 180 };

  it("leaves room under her for the pill, as wide as a card", () => {
    expect(catPetBaseSize(size)).toEqual({ width: CAT_PET_CARD_WIDTH, height: 139 + 60 });
    expect(catPetBaseSize({ width: 384, height: 416 })).toEqual({ width: 384, height: 476 });
  });

  it("is just the base box with nothing open", () => {
    const box = base(500, 300);
    expect(layoutCatPetWindow(box, size, null, area)).toEqual({
      window: box,
      base: { x: 0, y: 0 },
      card: null,
    });
  });

  it("puts a card under the pill by only growing the window downward", () => {
    const box = base(500, 300);
    const layout = layoutCatPetWindow(box, size, list, area);
    expect(layout.card?.placement).toBe("below");
    expect(layout.window).toEqual({ x: 500, y: 300, width: box.width, height: box.height + 180 });
    expect(layout.base).toEqual({ x: 0, y: 0 });
    expect(layout.card?.y).toBe(box.height);
  });

  it("puts the card beside her, never above, when the bottom of the screen is near", () => {
    // In the bottom-right corner: no room under her or to her right.
    const corner = base(1440 - CAT_PET_CARD_WIDTH - 24, 25 + 805 - 199 - 24);
    const layout = layoutCatPetWindow(corner, size, list, area);
    expect(layout.card?.placement).toBe("left");
    // She stays where she was on screen.
    expect(layout.window.x + layout.base.x).toBe(corner.x);
    expect(layout.window.y + layout.base.y).toBe(corner.y);
    // The card ends level with the pill zone and clears her sprite.
    const card = layout.card!;
    expect(layout.window.y + card.y + list.height).toBe(corner.y + corner.height);
    expect(layout.window.x + card.x + list.width).toBeLessThanOrEqual(
      corner.x + corner.width / 2 - size.width / 2,
    );
    expect(layout.window.y + layout.window.height).toBeLessThanOrEqual(25 + 805);
  });

  it("goes to her right at the bottom-left of the screen", () => {
    const layout = layoutCatPetWindow(base(0, 25 + 805 - 199), size, list, area);
    expect(layout.card?.placement).toBe("right");
    expect(layout.base.x).toBe(0);
  });
});
