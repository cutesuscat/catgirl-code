export type MobileStageLabel = ":3" | "Dev";

// Catgirl Code: every build but dev wears the ":3" badge, preview and production alike.
export function resolveMobileStageLabel(appVariant: unknown): MobileStageLabel | null {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- release channel names
  if (appVariant === "development") return "Dev";
  return ":3";
}
