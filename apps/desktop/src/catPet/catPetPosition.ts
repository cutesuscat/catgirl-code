export interface CatPetRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CatPetDisplay {
  readonly id: number;
  readonly label: string;
  readonly scaleFactor: number;
  readonly bounds: CatPetRect;
  readonly workArea: CatPetRect;
}

/** Where the pet sat on one display, as fractions of its work area, so it survives resolution changes. */
export interface CatPetSavedSpot {
  readonly xFrac: number;
  readonly yFrac: number;
}

export interface CatPetSavedPositions {
  readonly spots: Readonly<Record<string, CatPetSavedSpot>>;
  readonly lastDisplayKey: string | null;
}

export const EMPTY_CAT_PET_POSITIONS: CatPetSavedPositions = { spots: {}, lastDisplayKey: null };

const EDGE = 24;

/** A display's id is not stable across reboots everywhere, so its label and shape name it. */
export function catPetDisplayKey(display: CatPetDisplay): string {
  const { width, height } = display.bounds;
  return display.label.trim() !== ""
    ? display.label.trim()
    : `${width}x${height}@${display.scaleFactor}`;
}

const clampNumber = (value: number, min: number, max: number) =>
  Math.round(Math.min(Math.max(value, min), Math.max(min, max)));

/**
 * `slack` is how far the box may hang past the left and right edges of the work area: the
 * transparent margin beside her, so she can sit right at the edge although her box is wider.
 */
function clampToArea(
  point: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  area: CatPetRect,
  slack = 0,
): { readonly x: number; readonly y: number } {
  return {
    x: clampNumber(point.x, area.x - slack, area.x + area.width - size.width + slack),
    y: clampNumber(point.y, area.y, area.y + area.height - size.height),
  };
}

/** The display under a point, or the nearest one. */
export function displayAt(
  point: { readonly x: number; readonly y: number },
  displays: readonly CatPetDisplay[],
): CatPetDisplay | null {
  let best: CatPetDisplay | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const display of displays) {
    const { x, y, width, height } = display.bounds;
    const dx = Math.max(x - point.x, 0, point.x - (x + width));
    const dy = Math.max(y - point.y, 0, point.y - (y + height));
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      best = display;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Where the pet's box goes: the saved spot on the display she last used if it is still there,
 * else the primary display's saved spot, else its bottom-right corner.
 */
export function resolveCatPetPosition(
  saved: CatPetSavedPositions,
  displays: readonly CatPetDisplay[],
  primary: CatPetDisplay,
  size: { readonly width: number; readonly height: number },
  slack = 0,
): { readonly x: number; readonly y: number } {
  const byKey = new Map(displays.map((display) => [catPetDisplayKey(display), display] as const));
  const last = saved.lastDisplayKey === null ? undefined : byKey.get(saved.lastDisplayKey);
  const display = last ?? primary;
  const spot = saved.spots[catPetDisplayKey(display)];
  const area = display.workArea;
  if (spot === undefined) {
    return clampToArea(
      {
        x: area.x + area.width - size.width + slack - EDGE,
        y: area.y + area.height - size.height - EDGE,
      },
      size,
      area,
      slack,
    );
  }
  return clampToArea(
    {
      x: area.x - slack + spot.xFrac * Math.max(1, area.width - size.width + 2 * slack),
      y: area.y + spot.yFrac * Math.max(1, area.height - size.height),
    },
    size,
    area,
    slack,
  );
}

/** Records where she dropped the pet, on the display under its centre. */
export function rememberCatPetPosition(
  saved: CatPetSavedPositions,
  box: CatPetRect,
  displays: readonly CatPetDisplay[],
  slack = 0,
): { readonly saved: CatPetSavedPositions; readonly clamped: { x: number; y: number } } {
  const display = displayAt({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, displays);
  if (display === null) return { saved, clamped: { x: box.x, y: box.y } };
  const area = display.workArea;
  const clamped = clampToArea(box, box, area, slack);
  const fraction = (offset: number, room: number) =>
    room <= 0 ? 0 : Math.min(1, Math.max(0, offset / room));
  const key = catPetDisplayKey(display);
  return {
    saved: {
      spots: {
        ...saved.spots,
        [key]: {
          xFrac: fraction(clamped.x - area.x + slack, area.width - box.width + 2 * slack),
          yFrac: fraction(clamped.y - area.y, area.height - box.height),
        },
      },
      lastDisplayKey: key,
    },
    clamped,
  };
}

/** Forgets the spot on the display the pet is on, so it goes back to the corner. */
export function forgetCatPetPosition(
  saved: CatPetSavedPositions,
  displayKey: string,
): CatPetSavedPositions {
  const { [displayKey]: _dropped, ...spots } = saved.spots;
  return { spots, lastDisplayKey: displayKey };
}

/** Below her sprite: room for the pill, idle or opened into buttons, with its shadow. */
const CAT_PET_PILL_ZONE = 60;
/** The widest the opened pill gets, so a card beside her clears it. */
const CAT_PET_PILL_MAX_WIDTH = 120;
/** The task list and the pop-up, with room for their shadow. */
export const CAT_PET_CARD_WIDTH = 288;
const GAP = 4;

/**
 * The window when nothing is open: her sprite, centred, over the pill zone. It is as wide as a
 * card, so a card under her only ever makes the window taller and she never moves on screen.
 */
export function catPetBaseSize(pet: { readonly width: number; readonly height: number }): {
  readonly width: number;
  readonly height: number;
} {
  return {
    width: Math.max(pet.width, CAT_PET_CARD_WIDTH),
    height: pet.height + CAT_PET_PILL_ZONE,
  };
}

/**
 * How far her box may hang off the side of the screen: the transparent room beside her sprite
 * and the opened pill under it, so both stay fully on screen with her right at the edge.
 */
export function catPetSideSlack(pet: { readonly width: number; readonly height: number }): number {
  const visible = Math.max(pet.width, CAT_PET_PILL_MAX_WIDTH);
  return Math.max(0, Math.floor((catPetBaseSize(pet).width - visible) / 2));
}

export type CatPetCardPlacement = "below" | "left" | "right";

/**
 * The window around her base box and an open card (the task list or a pop-up). The card goes
 * under the pill when the work area has room, else beside her on the roomier side, level with
 * the pill. Nothing ever goes above or over her, and the base box keeps its place on screen.
 */
export function layoutCatPetWindow(
  base: CatPetRect,
  pet: { readonly width: number; readonly height: number },
  card: { readonly width: number; readonly height: number } | null,
  area: CatPetRect,
): {
  readonly window: CatPetRect;
  readonly base: { readonly x: number; readonly y: number };
  readonly card: {
    readonly x: number;
    readonly y: number;
    readonly placement: CatPetCardPlacement;
  } | null;
} {
  if (card === null) {
    return { window: base, base: { x: 0, y: 0 }, card: null };
  }
  const centre = base.x + base.width / 2;
  const bottom = area.y + area.height;
  let placement: CatPetCardPlacement;
  let cardX: number;
  let cardY: number;
  if (base.y + base.height + card.height <= bottom) {
    placement = "below";
    // Centred under her, but kept on screen when she sits at its edge.
    cardX = clampNumber(centre - card.width / 2, area.x, area.x + area.width - card.width);
    cardY = base.y + base.height;
  } else {
    // Clear of her sprite and of the opened pill under it.
    const half = Math.max(pet.width, CAT_PET_PILL_MAX_WIDTH) / 2 + GAP;
    const roomRight = area.x + area.width - (centre + half);
    const roomLeft = centre - half - area.x;
    placement = roomRight >= card.width || roomRight >= roomLeft ? "right" : "left";
    cardX = Math.round(placement === "right" ? centre + half : centre - half - card.width);
    cardY = clampNumber(base.y + base.height - card.height, area.y, bottom - card.height);
  }
  const left = Math.min(base.x, cardX);
  const top = Math.min(base.y, cardY);
  const right = Math.max(base.x + base.width, cardX + card.width);
  const end = Math.max(base.y + base.height, cardY + card.height);
  return {
    window: { x: left, y: top, width: right - left, height: end - top },
    base: { x: base.x - left, y: base.y - top },
    card: { x: cardX - left, y: cardY - top, placement },
  };
}
