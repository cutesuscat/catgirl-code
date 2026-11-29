import { describe, expect, it } from "vite-plus/test";

import { CAT_PET_MAX_NUDGE, parseCatPetPageMessage } from "./catPetChannels.ts";

describe("parseCatPetPageMessage", () => {
  it("keeps well-formed messages", () => {
    expect(parseCatPetPageMessage({ type: "press" })).toEqual({ type: "press" });
    expect(parseCatPetPageMessage({ type: "hover", on: true })).toEqual({
      type: "hover",
      on: true,
    });
    expect(parseCatPetPageMessage({ type: "panel-size", width: 280, height: 120 })).toEqual({
      type: "panel-size",
      width: 280,
      height: 120,
    });
    expect(parseCatPetPageMessage({ type: "open" })).toEqual({ type: "open" });
    expect(parseCatPetPageMessage({ type: "open", environmentId: "env", threadId: "t1" })).toEqual({
      type: "open",
      environmentId: "env",
      threadId: "t1",
    });
  });

  it("drops extra fields", () => {
    expect(parseCatPetPageMessage({ type: "menu", url: "https://example.com" })).toEqual({
      type: "menu",
    });
  });

  it("refuses unknown types, wrong field types and non-finite numbers", () => {
    expect(parseCatPetPageMessage(null)).toBeNull();
    expect(parseCatPetPageMessage("press")).toBeNull();
    expect(parseCatPetPageMessage({ type: "navigate" })).toBeNull();
    expect(parseCatPetPageMessage({ type: "hover", on: "yes" })).toBeNull();
    expect(parseCatPetPageMessage({ type: "nudge", dx: Number.NaN, dy: 0 })).toBeNull();
    expect(parseCatPetPageMessage({ type: "panel-size", width: Infinity, height: 10 })).toBeNull();
    expect(parseCatPetPageMessage({ type: "open", environmentId: 1, threadId: "t" })).toBeNull();
    expect(parseCatPetPageMessage({ type: "open", threadId: "t" })).toBeNull();
  });

  it("limits how far one nudge moves her", () => {
    expect(parseCatPetPageMessage({ type: "nudge", dx: 10_000, dy: -10_000 })).toEqual({
      type: "nudge",
      dx: CAT_PET_MAX_NUDGE,
      dy: -CAT_PET_MAX_NUDGE,
    });
  });
});
