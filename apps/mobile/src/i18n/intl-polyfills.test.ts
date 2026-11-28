import { describe, expect, it } from "vite-plus/test";

import "./intl-polyfills";

describe("Intl.PluralRules cache", () => {
  it("shares one instance between equal plain arguments", () => {
    const first = new Intl.PluralRules("en", { type: "cardinal" });
    const second = new Intl.PluralRules("en", { type: "cardinal" });

    expect(second).toBe(first);
    expect(new Intl.PluralRules(["en"], { type: "cardinal" })).toBe(
      new Intl.PluralRules(["en"], { type: "cardinal" }),
    );
    expect(first.select(1)).toBe("one");
    expect(first.select(2)).toBe("other");
    expect(first).toBeInstanceOf(Intl.PluralRules);
  });

  it("keeps different arguments apart", () => {
    const cardinal = new Intl.PluralRules("en", { type: "cardinal" });
    const ordinal = new Intl.PluralRules("en", { type: "ordinal" });

    expect(ordinal).not.toBe(cardinal);
    expect(ordinal.select(2)).toBe("two");
    expect(new Intl.PluralRules("ru").select(2)).toBe("few");
    expect(new Intl.PluralRules("ru")).not.toBe(new Intl.PluralRules("en"));
  });

  it("builds a fresh one for arguments it cannot key", () => {
    const locale = new Intl.Locale("en");

    expect(new Intl.PluralRules(locale as unknown as string)).not.toBe(
      new Intl.PluralRules(locale as unknown as string),
    );
    expect(Intl.PluralRules.supportedLocalesOf(["en", "xx"])).toEqual(["en"]);
  });
});
