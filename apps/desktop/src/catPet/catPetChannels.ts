import type { CatPetMotion, CatPetSnapshot, CatPetThread } from "@t3tools/contracts/catPet";
export type { CatPetCommand, CatPetStatus } from "@t3tools/contracts/catPet";
import type { CatPetSpec, CatPetState } from "@t3tools/shared/catPetSprite";

import type { CatPetCardPlacement } from "./catPetPosition.ts";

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
  | { readonly type: "press" }
  | { readonly type: "release" }
  | { readonly type: "open"; readonly environmentId?: string; readonly threadId?: string }
  | { readonly type: "new-thread" }
  | { readonly type: "list"; readonly open: boolean }
  | { readonly type: "toast-hover"; readonly on: boolean }
  | { readonly type: "menu" };

const isId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 256;

/**
 * Checks a message from the pet page field by field. The page is sandboxed and trusted, but a
 * decoder bug in a custom spritesheet must not be able to hand main a non-string id.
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
      return { type: message.type };
    case "pointer":
      return typeof message.over === "boolean" ? { type: "pointer", over: message.over } : null;
    case "list":
      return typeof message.open === "boolean" ? { type: "list", open: message.open } : null;
    case "toast-hover":
      return typeof message.on === "boolean" ? { type: "toast-hover", on: message.on } : null;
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

/** The task list under the pill; "none" when only the pill shows. */
export type CatPetPanel = "none" | "list";

/** The card slot's sizes, shared by main (which sizes the window) and the page (which draws it). */
export const CAT_PET_CARD_INSET = 8;
export const CAT_PET_LIST_ROW_HEIGHT = 30;
export const CAT_PET_LIST_PADDING = 5;
export const CAT_PET_TOAST_HEIGHT = 34;

/** A one-line pop-up under the pill about one thread. */
export interface CatPetToast {
  /** A new id is a new pop-up, even for the same thread. */
  readonly id: number;
  readonly thread: CatPetThread;
  /** Its last moments: the page fades it out. */
  readonly fading: boolean;
}

export interface CatPetRenderMessage {
  /** Sent when the pet changes; the page keeps the last one. */
  readonly pet: {
    readonly spec: CatPetSpec;
    readonly sheetUrl: string;
    readonly sheetWidth: number;
    readonly sheetHeight: number;
  } | null;
  readonly state: CatPetState;
  /** Titles are already removed when she hides them; seen and stale finishes are gone. */
  readonly snapshot: CatPetSnapshot | null;
  readonly motion: CatPetMotion;
  /** On battery, idle shows its still frame. */
  readonly stillWhenIdle: boolean;
  /** Hidden or the screen is locked: no timers at all. */
  readonly paused: boolean;
  readonly petSize: { readonly width: number; readonly height: number };
  readonly layout: {
    readonly pet: { readonly x: number; readonly y: number };
    /** The pill's top edge and horizontal centre. */
    readonly pill: { readonly x: number; readonly y: number };
    /** The slot for the task list or a pop-up, including its shadow inset. */
    readonly card: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly placement: CatPetCardPlacement;
    } | null;
  };
  readonly panel: CatPetPanel;
  readonly toast: CatPetToast | null;
  /** Her right-click menu is open: she shows fully. */
  readonly menuOpen: boolean;
  /** 0.01 to 1 while nothing draws her attention; the page shows her fully when something does. */
  readonly opacity: number;
  /** macOS and Windows forward mouse moves over transparent pixels; Linux does not. */
  readonly clickThrough: boolean;
}
