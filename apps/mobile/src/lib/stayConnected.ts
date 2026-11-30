/**
 * Catgirl Code: how long the app keeps its connections once she leaves it. Android only; the
 * window is held by a foreground service, because Android 15 blocks a backgrounded app's
 * network within seconds.
 */
export type StayConnectedMode = "off" | "10m" | "agent" | "always";

export const STAY_CONNECTED_MODES: ReadonlyArray<StayConnectedMode> = [
  "off",
  "10m",
  "agent",
  "always",
];

export const DEFAULT_STAY_CONNECTED_MODE: StayConnectedMode = "10m";

export function isStayConnectedMode(value: unknown): value is StayConnectedMode {
  return (STAY_CONNECTED_MODES as ReadonlyArray<unknown>).includes(value);
}
