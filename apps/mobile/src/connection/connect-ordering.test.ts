import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
}));

import {
  connectRankOf,
  screenEnvironmentIdFromPathname,
  summarizeConnectActivity,
} from "./connect-ordering";

const env = (name: string) => EnvironmentId.make(name);

describe("connect ordering", () => {
  const threads = [
    { environmentId: env("laptop"), updatedAt: "2026-11-30T09:00:00.000Z", working: false },
    { environmentId: env("server"), updatedAt: "2026-11-30T08:00:00.000Z", working: true },
    { environmentId: env("pi"), updatedAt: "2026-11-29T08:00:00.000Z", working: false },
    { environmentId: env("laptop"), updatedAt: "2026-11-30T10:00:00.000Z", working: false },
    { environmentId: env("vps"), updatedAt: "not a date", working: false },
  ];
  const activity = summarizeConnectActivity(threads, (thread) => thread.working);

  it("sums up which machines work and which had the latest activity", () => {
    expect([...activity.working]).toEqual([env("server")]);
    expect(activity.mostRecent).toBe(env("laptop"));
    expect(activity.latest.get(env("laptop"))).toBe(Date.parse("2026-11-30T10:00:00.000Z"));
    expect(activity.latest.has(env("vps"))).toBe(false);
  });

  it("puts the screen's machine first, then working and recent ones, then the rest", () => {
    expect(connectRankOf(env("pi"), env("pi"), activity).tier).toBe(0);
    expect(connectRankOf(env("server"), env("pi"), activity).tier).toBe(1);
    expect(connectRankOf(env("laptop"), env("pi"), activity).tier).toBe(1);
    expect(connectRankOf(env("pi"), null, activity)).toEqual({
      tier: 2,
      recency: Date.parse("2026-11-29T08:00:00.000Z"),
    });
    expect(connectRankOf(env("vps"), null, activity)).toEqual({ tier: 2, recency: 0 });
  });

  it("reads the machine from the screens that show one", () => {
    expect(screenEnvironmentIdFromPathname("/threads/env-1/thread-2")).toBe(env("env-1"));
    expect(screenEnvironmentIdFromPathname("/threads/env-1/thread-2/terminal")).toBe(env("env-1"));
    expect(screenEnvironmentIdFromPathname("/pull-requests/env-3/p/r/4")).toBe(env("env-3"));
    expect(screenEnvironmentIdFromPathname("/settings/environments/env%204")).toBe(env("env 4"));
    expect(screenEnvironmentIdFromPathname("/")).toBeNull();
    expect(screenEnvironmentIdFromPathname("/threads")).toBeNull();
    expect(screenEnvironmentIdFromPathname("/settings/follow-ups")).toBeNull();
  });
});
