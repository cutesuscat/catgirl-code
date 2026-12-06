import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import { AsyncResult } from "effect/reactivity";
import { msg, part, plural } from "gt-react-native";

import { m } from "../i18n/messages";
import { DEFAULT_STAY_CONNECTED_MODE } from "../lib/stayConnected";
import { appAtomRegistry } from "../state/atom-registry";
import { mobilePreferencesAtom } from "../state/preferences";
import { connectedEnvironmentIdsAtom } from "../state/presentation";
import { environmentThreadShells } from "../state/threads";
import { environmentCatalog } from "./catalog";
import { currentConnectActivity } from "./connect-ordering";
import { configureStayConnected, stayConnectedAvailable } from "./stay-connected-native";

export const STAY_CONNECTED_CHANNEL_NAME = msg({
  context: "Android notification channel and title while the app keeps its connections open",
})`Staying connected`;

/** "Connected to N machines", for the stay-connected notification. */
export function stayConnectedText(connected: number): string {
  return m(
    msg({ context: "Android notification while the app keeps its connections open" })`${plural(
      { count: connected },
      {
        "=0": "Waiting for your machines",
        one: part`Connected to ${{ count: connected }} machine`,
        other: part`Connected to ${{ count: connected }} machines`,
      },
    )}`,
  );
}

/**
 * Catgirl Code: tells the native stay-connected service what it needs before she leaves the
 * app: the setting, her machines, whether an agent works, and its text in her language.
 */
export function installStayConnected(): () => void {
  let lastPushed = "";
  const push = () => {
    if (!stayConnectedAvailable) return;
    const preferences = appAtomRegistry.get(mobilePreferencesAtom);
    const mode = AsyncResult.isSuccess(preferences)
      ? (preferences.value.stayConnected ?? DEFAULT_STAY_CONNECTED_MODE)
      : DEFAULT_STAY_CONNECTED_MODE;
    const enabled = new Set(
      enabledEnvironmentIds(appAtomRegistry.get(environmentCatalog.catalogValueAtom)),
    );
    const connected = appAtomRegistry
      .get(connectedEnvironmentIdsAtom)
      .filter((environmentId) => enabled.has(environmentId)).length;
    const working = [...currentConnectActivity().working].some((environmentId) =>
      enabled.has(environmentId),
    );
    const texts = {
      channel: m(STAY_CONNECTED_CHANNEL_NAME),
      title: m(STAY_CONNECTED_CHANNEL_NAME),
      text: stayConnectedText(connected),
      disconnect: m(
        msg({ context: "Android notification action: close every connection now" })`Disconnect`,
      ),
    };
    const key = JSON.stringify([mode, enabled.size, working, texts]);
    if (key === lastPushed) return;
    lastPushed = key;
    configureStayConnected(mode, enabled.size, working, texts);
  };

  const unsubscribers = [
    appAtomRegistry.subscribe(environmentThreadShells.quietThreadShellsAtom, push),
    appAtomRegistry.subscribe(mobilePreferencesAtom, push),
    appAtomRegistry.subscribe(environmentCatalog.catalogValueAtom, push),
    appAtomRegistry.subscribe(connectedEnvironmentIdsAtom, push, { immediate: true }),
  ];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}
