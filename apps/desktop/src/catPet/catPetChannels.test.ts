import { describe, expect, it } from "vite-plus/test";

import { parseCatPetPageMessage } from "./catPetChannels.ts";

describe("parseCatPetPageMessage", () => {
  it("keeps well-formed messages", () => {
    expect(parseCatPetPageMessage({ type: "press" })).toEqual({ type: "press" });
    expect(parseCatPetPageMessage({ type: "list", open: true })).toEqual({
      type: "list",
      open: true,
    });
    expect(parseCatPetPageMessage({ type: "toast-hover", on: false })).toEqual({
      type: "toast-hover",
      on: false,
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

  it("refuses unknown types and wrong field types", () => {
    expect(parseCatPetPageMessage(null)).toBeNull();
    expect(parseCatPetPageMessage("press")).toBeNull();
    expect(parseCatPetPageMessage({ type: "navigate" })).toBeNull();
    // The old bubble and tray messages are gone.
    expect(parseCatPetPageMessage({ type: "hover", on: true })).toBeNull();
    expect(parseCatPetPageMessage({ type: "nudge", dx: 8, dy: 0 })).toBeNull();
    expect(parseCatPetPageMessage({ type: "list", open: "yes" })).toBeNull();
    expect(parseCatPetPageMessage({ type: "open", environmentId: 1, threadId: "t" })).toBeNull();
    expect(parseCatPetPageMessage({ type: "open", threadId: "t" })).toBeNull();
  });
});
