import type { CatPetMotion, CatPetSnapshot } from "@t3tools/contracts";
export type { CatPetCommand, CatPetStatus } from "@t3tools/contracts";
import type { CatPetSpec, CatPetState } from "@t3tools/shared/catPetSprite";

// Catgirl Code's own channels, kept out of upstream's channels.ts.
/** Pet page -> main. */
export const CAT_PET_PAGE_CHANNEL = "catgirl:pet-page";
/** Main -> pet page. */
export const CAT_PET_RENDER_CHANNEL = "catgirl:pet-render";
/** App window -> main: the summary to draw. */
export const CAT_PET_SNAPSHOT_CHANNEL = "catgirl:pet-snapshot";
/** App window -> main: the pets on offer, for the settings picker. */
export const CAT_PET_LIST_CHANNEL = "catgirl:pet-list";
/** App window -> main: where the pet ended up and whether its shortcut works. */
export const CAT_PET_STATUS_CHANNEL = "catgirl:pet-status";
/** Main -> app window: open a thread, start one, open settings, or change a pet setting. */
export const CAT_PET_COMMAND_CHANNEL = "catgirl:pet-command";

export type CatPetPageMessage =
  | { readonly type: "ready" }
  | { readonly type: "pointer"; readonly over: boolean }
  | { readonly type: "hover"; readonly on: boolean }
  | { readonly type: "panel-size"; readonly width: number; readonly height: number }
  | { readonly type: "press" }
  | { readonly type: "release" }
  | { readonly type: "open"; readonly environmentId?: string; readonly threadId?: string }
  | { readonly type: "new-thread" }
  | { readonly type: "tray"; readonly open: boolean }
  | { readonly type: "menu" }
  | { readonly type: "nudge"; readonly dx: number; readonly dy: number }
  | { readonly type: "reset-position" };

/** The largest step one nudge may take, in points. */
export const CAT_PET_MAX_NUDGE = 64;

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 256;

/**
 * Checks a message from the pet page field by field. The page is sandboxed and trusted, but a
 * decoder bug in a custom spritesheet must not be able to hand main a NaN or a non-string id.
 */
export function parseCatPetPageMessage(raw: unknown): CatPetPageMessage | null {
  if (typeof raw !== "object" || raw === null) return null;
  const message = raw as Record<string, unknown>;
  switch (message.type) {
    case "ready":
    case "press":
    case "release":
    case "new-thread":
    case "menu":
    case "reset-position":
      return { type: message.type };
    case "pointer":
      return typeof message.over === "boolean" ? { type: "pointer", over: message.over } : null;
    case "hover":
      return typeof message.on === "boolean" ? { type: "hover", on: message.on } : null;
    case "tray":
      return typeof message.open === "boolean" ? { type: "tray", open: message.open } : null;
    case "panel-size":
      return isFiniteNumber(message.width) && isFiniteNumber(message.height)
        ? { type: "panel-size", width: message.width, height: message.height }
        : null;
    case "nudge": {
      if (!isFiniteNumber(message.dx) || !isFiniteNumber(message.dy)) return null;
      const clamp = (value: number) =>
        Math.min(Math.max(value, -CAT_PET_MAX_NUDGE), CAT_PET_MAX_NUDGE);
      return { type: "nudge", dx: clamp(message.dx), dy: clamp(message.dy) };
    }
    case "open": {
      const { environmentId, threadId } = message;
      if (environmentId === undefined && threadId === undefined) return { type: "open" };
      return isId(environmentId) && isId(threadId)
        ? { type: "open", environmentId, threadId }
        : null;
    }
    default:
      return null;
  }
}

export type CatPetPanel = "none" | "bubble" | "tray";

export interface CatPetRenderMessage {
  /** Sent when the pet changes; the page keeps the last one. */
  readonly pet: {
    readonly spec: CatPetSpec;
    readonly sheetUrl: string;
    readonly sheetWidth: number;
    readonly sheetHeight: number;
  } | null;
  readonly state: CatPetState;
  /** Titles are already removed when the bubble shows counts only. */
  readonly snapshot: CatPetSnapshot | null;
  readonly appClosed: boolean;
  readonly motion: CatPetMotion;
  /** On battery, idle shows its still frame. */
  readonly stillWhenIdle: boolean;
  /** Hidden or the screen is locked: no timers at all. */
  readonly paused: boolean;
  readonly petSize: { readonly width: number; readonly height: number };
  readonly layout: {
    readonly pet: { readonly x: number; readonly y: number };
    readonly panel: { readonly x: number; readonly y: number; readonly above: boolean } | null;
  };
  readonly panel: CatPetPanel;
  /** Her right-click menu is open: she shows fully. */
  readonly menuOpen: boolean;
  /** 0.01 to 1 while nothing draws her attention; the page shows her fully when something does. */
  readonly opacity: number;
  /** macOS and Windows forward mouse moves over transparent pixels; Linux does not. */
  readonly clickThrough: boolean;
}
