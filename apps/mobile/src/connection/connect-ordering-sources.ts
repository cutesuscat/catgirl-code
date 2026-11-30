import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";

import { appAtomRegistry } from "../state/atom-registry";
import { shellCachesReadAtom } from "../state/shell";
import { environmentThreadShells } from "../state/threads";
import {
  type ConnectActivity,
  markConnectOrderingReady,
  setConnectActivitySource,
  summarizeConnectActivity,
} from "./connect-ordering";

/**
 * Feeds the connect order with the cached chats' activity. Installed from the app, because the
 * thread atoms depend on the connection layer that reads the order.
 */
export function installConnectOrderingSources(): () => void {
  let threads = appAtomRegistry.get(environmentThreadShells.quietThreadShellsAtom);
  let summarized: typeof threads | null = null;
  let activity: ConnectActivity | null = null;
  setConnectActivitySource(() => {
    if (activity === null || summarized !== threads) {
      activity = summarizeConnectActivity(threads, isThreadWorking);
      summarized = threads;
    }
    return activity;
  });
  const unsubscribers = [
    appAtomRegistry.subscribe(environmentThreadShells.quietThreadShellsAtom, (next) => {
      threads = next;
    }),
    appAtomRegistry.subscribe(
      shellCachesReadAtom,
      (read) => {
        if (read) markConnectOrderingReady();
      },
      { immediate: true },
    ),
  ];
  return () => {
    for (const unsubscribe of unsubscribers) unsubscribe();
  };
}
