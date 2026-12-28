// oxlint-disable effecttsgo/global-timers, effecttsgo/global-date -- The player takes plain timers; these tests drive them with fake ones.
import { describe, expect, it, vi } from "vite-plus/test";

import {
  CAT_PET_SLEEP_AFTER_MS,
  CatPetPlayer,
  catPetDisplayWidth,
  catPetDotColors,
  catPetStatusLine,
  catPetTaskCounts,
  catPetTaskLook,
  checkCatPetSheet,
  isCatPetBusy,
  isSafeCatPetPath,
  nextCatPetWaitingThread,
  parseCatPetManifest,
  resolveCatPetState,
  type CatPetAnimation,
  type CatPetSpec,
} from "./catPetSprite.ts";

const ours = {
  id: "marmalade",
  displayName: "Marmalade",
  description: "Gingham.",
  catgirl: {
    version: 1,
    sheetPath: "sheet.webp",
    cell: { width: 192, height: 208 },
    imageRendering: "auto",
    animations: {
      idle: { row: 0, frames: 6, durations: [900, 130, 500, 500, 260, 500], stillFrame: 0 },
      working: { row: 1, frames: 6, durations: [120] },
      "needs-you": { row: 2, frames: 6, durations: [140] },
      done: { row: 3, frames: 6, durations: [130] },
      error: { row: 4, frames: 8, durations: [140] },
      limited: { row: 5, frames: 6, durations: [700] },
      sleeping: { row: 6, frames: 6, durations: [600] },
      held: { row: 7, frames: 8, durations: [140] },
    },
  },
};

const spec = (raw: unknown, id = "x"): CatPetSpec => {
  const result = parseCatPetManifest(raw, id);
  if (!result.ok) throw new Error(result.reason);
  return result.spec;
};

describe("parseCatPetManifest", () => {
  it("reads our format with every state", () => {
    const pet = spec(ours);
    expect(pet.format).toBe("catgirl");
    expect(pet.animations.held).toMatchObject({ row: 7, frames: 8 });
    expect(pet.animations.idle.durations).toHaveLength(6);
  });

  it("reads a Codex pet.json as the 8x9 atlas, mapping the states Codex lacks", () => {
    const pet = spec(
      { id: "dewey", displayName: "Dewey", spritesheetPath: "spritesheet.webp" },
      "dewey",
    );
    expect(pet.format).toBe("codex");
    expect(pet.animations.working.row).toBe(7);
    expect(pet.animations["needs-you"].row).toBe(6);
    expect(pet.animations.done.row).toBe(8);
    expect(pet.animations.limited.row).toBe(6);
    expect(pet.animations.sleeping).toMatchObject({ row: 0, frames: 1, dim: true });
    expect(pet.animations.held).toMatchObject({ row: 4, frames: 1 });
  });

  it("names a Codex pet after its folder when the fields are missing", () => {
    expect(spec({}, "folder-name")).toMatchObject({
      id: "folder-name",
      displayName: "folder-name",
      sheetPath: "spritesheet.webp",
    });
  });

  it("falls back for the states our format leaves out", () => {
    const { limited: _l, sleeping: _s, held: _h, ...rest } = ours.catgirl.animations;
    const pet = spec({ ...ours, catgirl: { ...ours.catgirl, animations: rest } });
    expect(pet.animations.limited.row).toBe(2);
    expect(pet.animations.sleeping).toMatchObject({ row: 0, dim: true });
    expect(pet.animations.held.row).toBe(0);
  });

  it("rejects bad files", () => {
    expect(parseCatPetManifest(null, "x")).toMatchObject({ ok: false });
    expect(parseCatPetManifest([1, 2], "x")).toMatchObject({ ok: false });
    expect(parseCatPetManifest({ spritesheetPath: "../../etc/passwd.png" }, "x")).toMatchObject({
      ok: false,
    });
    expect(parseCatPetManifest({ spritesheetPath: "/abs/sheet.png" }, "x")).toMatchObject({
      ok: false,
    });
    expect(parseCatPetManifest({ spritesheetPath: "evil.js" }, "x")).toMatchObject({ ok: false });
    expect(parseCatPetManifest({ catgirl: "nope" }, "x")).toMatchObject({ ok: false });
    expect(
      parseCatPetManifest({ catgirl: { sheetPath: "s.webp", animations: {} } }, "x"),
    ).toMatchObject({ ok: false, reason: "no idle animation" });
  });

  it("ignores junk durations and out-of-range still frames", () => {
    const pet = spec({
      catgirl: {
        sheetPath: "s.png",
        animations: { idle: { row: 0, frames: 2, durations: ["a", -5, 1e9], stillFrame: 9 } },
      },
    });
    expect(pet.animations.idle.durations).toEqual([200]);
    expect(pet.animations.idle.stillFrame).toBe(0);
  });
});

describe("her colour", () => {
  it("reads a #rrggbb accent from our format and ignores anything else", () => {
    expect(spec(ours).accent).toBeNull();
    expect(spec({ ...ours, catgirl: { ...ours.catgirl, accent: "#EE7F2E" } }).accent).toBe(
      "#ee7f2e",
    );
    expect(spec({ ...ours, catgirl: { ...ours.catgirl, accent: "red" } }).accent).toBeNull();
    expect(spec({ ...ours, catgirl: { ...ours.catgirl, accent: "#fff" } }).accent).toBeNull();
    expect(spec({}, "codex").accent).toBeNull();
  });

  it("keeps the default dots for a pet without a colour", () => {
    expect(catPetDotColors(null)).toBeNull();
  });

  it("puts her running dots in her colour, lighter on dark", () => {
    const blue = catPetDotColors("#2f5fb0")!;
    expect(blue.light).toEqual({ work: "#2f5fb0", ask: null, ok: null });
    expect(blue.dark.work).not.toBe("#2f5fb0");
    expect(blue.dark.ask).toBeNull();
  });

  it("moves needs-you off an orange pet and done off a green one", () => {
    // Orange: the warm needs-you dot would look like her running dots, so it turns raspberry.
    expect(catPetDotColors("#ee7f2e")!.light).toMatchObject({ ask: "#d6336c", ok: null });
    // Pink: needs-you turns amber rather than raspberry, which is too close to pink.
    expect(catPetDotColors("#e2637a")!.light).toMatchObject({ ask: "#d4900f", ok: null });
    // Green: done turns blue.
    expect(catPetDotColors("#507744")!.light).toMatchObject({ ask: null, ok: "#3a7fd0" });
  });
});

describe("isSafeCatPetPath", () => {
  it("accepts images inside the folder only", () => {
    expect(isSafeCatPetPath("sheet.webp")).toBe(true);
    expect(isSafeCatPetPath("art/sheet.PNG")).toBe(true);
    expect(isSafeCatPetPath("C:\\x.png")).toBe(false);
    expect(isSafeCatPetPath("a/../../b.png")).toBe(false);
    expect(isSafeCatPetPath("sheet.svg")).toBe(false);
  });
});

describe("checkCatPetSheet", () => {
  it("requires whole cells covering every row used, and the exact atlas for Codex", () => {
    const pet = spec(ours);
    expect(checkCatPetSheet(pet, { width: 1536, height: 1664 })).toBeNull();
    expect(checkCatPetSheet(pet, { width: 1500, height: 1664 })).toMatch(/multiple/);
    expect(checkCatPetSheet(pet, { width: 1536, height: 208 * 7 })).toMatch(/held/);
    const codex = spec({});
    expect(checkCatPetSheet(codex, { width: 1536, height: 1872 })).toBeNull();
    expect(checkCatPetSheet(codex, { width: 1536, height: 1664 })).toMatch(/Codex/);
    expect(checkCatPetSheet(codex, { width: 0, height: 0 })).toMatch(/empty/);
  });
});

describe("resolveCatPetState", () => {
  const base = { held: false, celebrating: false, appClosed: false, idleSince: null, now: 0 };
  it("orders held > needs-you > limited > error > done > working > idle", () => {
    expect(resolveCatPetState({ ...base, mood: "needs-you", held: true })).toBe("held");
    expect(resolveCatPetState({ ...base, mood: "needs-you", celebrating: true })).toBe("needs-you");
    expect(resolveCatPetState({ ...base, mood: "limited", celebrating: true })).toBe("limited");
    expect(resolveCatPetState({ ...base, mood: "error", celebrating: true })).toBe("error");
    expect(resolveCatPetState({ ...base, mood: "working", celebrating: true })).toBe("done");
    expect(resolveCatPetState({ ...base, mood: "working" })).toBe("working");
    expect(resolveCatPetState({ ...base, mood: "idle" })).toBe("idle");
  });

  it("sleeps after ten idle minutes, or while the app window is closed", () => {
    const idle = { ...base, mood: "idle" as const, idleSince: 1_000 };
    expect(resolveCatPetState({ ...idle, now: 1_000 + CAT_PET_SLEEP_AFTER_MS - 1 })).toBe("idle");
    expect(resolveCatPetState({ ...idle, now: 1_000 + CAT_PET_SLEEP_AFTER_MS })).toBe("sleeping");
    expect(resolveCatPetState({ ...base, mood: "working", appClosed: true })).toBe("sleeping");
    expect(isCatPetBusy("done")).toBe(true);
    expect(isCatPetBusy("sleeping")).toBe(false);
  });
});

describe("CatPetPlayer", () => {
  const animation: CatPetAnimation = {
    row: 3,
    frames: 3,
    durations: [100, 200, 300],
    stillFrame: 1,
  };

  it("steps frames on their own durations, plays a set number of passes, then ends", () => {
    vi.useFakeTimers();
    const frames: number[] = [];
    const onEnd = vi.fn();
    const player = new CatPetPlayer(
      { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as never) },
      (_animation, frame) => frames.push(frame),
    );
    player.play(animation, { reduced: false, loops: 2, onEnd });
    vi.advanceTimersByTime(100);
    expect(frames).toEqual([0, 1]);
    vi.advanceTimersByTime(200 + 300 + 600);
    expect(frames).toEqual([0, 1, 2, 0, 1, 2]);
    expect(onEnd).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(10_000);
    expect(frames).toHaveLength(6);
    vi.useRealTimers();
  });

  it("draws the still frame once with reduced motion, and stops cleanly", () => {
    vi.useFakeTimers();
    const frames: number[] = [];
    const player = new CatPetPlayer(
      { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as never) },
      (_animation, frame) => frames.push(frame),
    );
    player.play(animation, { reduced: true });
    vi.advanceTimersByTime(5_000);
    expect(frames).toEqual([1]);
    player.play(animation, { reduced: false });
    player.stop();
    vi.advanceTimersByTime(5_000);
    expect(frames).toEqual([1, 0]);
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});

describe("catPetDisplayWidth", () => {
  const sizes = ["xs", "s", "m", "l", "xl"] as const;

  it("keeps pixel pets at whole multiples of 96, never shrinking up the slider", () => {
    const widths = sizes.map((size) => catPetDisplayWidth(size, "pixelated"));
    for (const width of widths) expect(width % 96).toBe(0);
    expect(widths).toEqual([96, 96, 192, 288, 384]);
  });

  it("grows vector pets at every stop, keeping the first build's small, medium and large", () => {
    expect(sizes.map((size) => catPetDisplayWidth(size, "auto"))).toEqual([64, 96, 128, 192, 256]);
  });
});

describe("the pill's status", () => {
  const now = new Date(2026, 10, 28, 12, 0);
  const base = {
    working: 0,
    needsYou: 0,
    limited: 0,
    failed: 0,
    limit: null,
    threads: [] as Array<{ kind: "approval" | "failed" | "working" | "done" }>,
  };

  it("counts working runs, threads that need her, and unseen finishes", () => {
    expect(catPetTaskCounts(null)).toEqual({ working: 0, attention: 0, done: 0 });
    expect(
      catPetTaskCounts({
        ...base,
        working: 3,
        needsYou: 1,
        failed: 1,
        limited: 1,
        threads: [{ kind: "approval" }, { kind: "working" }, { kind: "done" }, { kind: "done" }],
      }),
    ).toEqual({ working: 3, attention: 3, done: 2 });
  });

  it("says it in one line, most urgent first, and nothing when quiet", () => {
    expect(
      catPetStatusLine(
        {
          ...base,
          working: 2,
          needsYou: 1,
          limit: { label: "Claude", resetsAt: new Date(2026, 10, 28, 18, 40).toISOString() },
          threads: [{ kind: "approval" }, { kind: "done" }],
        },
        { now, locale: "en-GB" },
      ),
    ).toBe("1 needs you · Claude limit resets 18:40 · 2 working · 1 done");
    expect(catPetStatusLine({ ...base, needsYou: 2, failed: 1 }, { now })).toBe(
      "2 need you · 1 failed",
    );
    expect(catPetStatusLine(base, { now })).toBe("");
    expect(catPetStatusLine(null, { now })).toBe("");
  });

  it("gives asking threads one look", () => {
    expect(catPetTaskLook("approval")).toBe("needs-you");
    expect(catPetTaskLook("request")).toBe("needs-you");
    expect(catPetTaskLook("limited")).toBe("limited");
    expect(catPetTaskLook("done")).toBe("done");
  });
});

describe("nextCatPetWaitingThread", () => {
  const thread = (threadId: string, kind: "approval" | "limited" | "failed" | "working" | "done") =>
    ({ environmentId: "e", threadId, kind }) as const;
  const threads = [
    thread("ask", "approval"),
    thread("out", "limited"),
    thread("busy", "working"),
    thread("broke", "failed"),
    thread("fin", "done"),
  ];

  it("opens the first waiting thread when none of them is open", () => {
    expect(nextCatPetWaitingThread(threads, null)?.threadId).toBe("ask");
    expect(nextCatPetWaitingThread(threads, "e:busy")?.threadId).toBe("ask");
  });

  it("goes on to the next waiting one, skipping work and finishes, and wraps round", () => {
    expect(nextCatPetWaitingThread(threads, "e:ask")?.threadId).toBe("out");
    expect(nextCatPetWaitingThread(threads, "e:out")?.threadId).toBe("broke");
    expect(nextCatPetWaitingThread(threads, "e:broke")?.threadId).toBe("ask");
  });

  it("finds nothing when nothing is waiting", () => {
    expect(nextCatPetWaitingThread([thread("busy", "working"), thread("fin", "done")], null)).toBe(
      null,
    );
  });
});
