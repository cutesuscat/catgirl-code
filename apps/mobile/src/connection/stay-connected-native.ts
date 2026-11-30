import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import type { StayConnectedMode } from "../lib/stayConnected";

export type StayConnectedEndReason = "time" | "disconnect" | "off" | "task-removed" | "failed";

export interface StayConnectedTexts {
  readonly channel: string;
  readonly title: string;
  readonly text: string;
  readonly disconnect: string;
}

interface StayConnectedModule {
  configure(
    mode: StayConnectedMode,
    machines: number,
    agentWorking: boolean,
    texts: StayConnectedTexts,
  ): void;
  isHolding(): boolean;
  release(): void;
  addListener(
    name: "onEnd",
    listener: (event: { readonly reason: StayConnectedEndReason }) => void,
  ): { remove(): void };
}

// iOS has no such service: the module is Android only, and every call is a no-op elsewhere.
const native =
  Platform.OS === "android"
    ? requireOptionalNativeModule<StayConnectedModule>("T3StayConnected")
    : null;

export const stayConnectedAvailable = native !== null;

export function configureStayConnected(
  mode: StayConnectedMode,
  machines: number,
  agentWorking: boolean,
  texts: StayConnectedTexts,
): void {
  native?.configure(mode, machines, agentWorking, texts);
}

/** True while a stay-connected window holds the connections in the background. */
export function stayConnectedHolding(): boolean {
  return native?.isHolding() ?? false;
}

/** The connections are closed; the service can stop. */
export function releaseStayConnected(): void {
  native?.release();
}

export function onStayConnectedEnd(listener: (reason: StayConnectedEndReason) => void): () => void {
  const subscription = native?.addListener("onEnd", (event) => listener(event.reason));
  return () => subscription?.remove();
}
