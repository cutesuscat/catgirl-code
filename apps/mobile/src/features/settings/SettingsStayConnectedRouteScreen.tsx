import { msg, useGT, useMessages } from "gt-react-native";
import { useAtomValue } from "@effect/atom-react";
import { AsyncResult } from "effect/reactivity";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { AppText as Text } from "../../components/ui/AppText";
import { ListChoiceRow as SettingsChoiceRow } from "../../components/ui/ListChoiceRow";
import { DEFAULT_STAY_CONNECTED_MODE, type StayConnectedMode } from "../../lib/stayConnected";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";

export const STAY_CONNECTED_OPTIONS: ReadonlyArray<{
  readonly mode: StayConnectedMode;
  readonly label: string;
  readonly description: string;
}> = [
  {
    mode: "off",
    label: msg("Off", { $context: "stay connected in the background: never" }),
    description: msg("Your machines reconnect when you come back to the app."),
  },
  {
    mode: "10m",
    label: msg("10 minutes", { $context: "stay connected in the background for this long" }),
    description: msg("Your machines stay connected for 10 minutes after you leave the app."),
  },
  {
    mode: "agent",
    label: msg("While an agent is working"),
    description: msg("10 minutes, or longer while an agent is working on any of your machines."),
  },
  {
    mode: "always",
    label: msg("Always", { $context: "stay connected in the background: with no time limit" }),
    description: msg("Your machines stay connected until you tap Disconnect in the notification."),
  },
];

export function stayConnectedOptionLabel(mode: StayConnectedMode): string {
  return (
    STAY_CONNECTED_OPTIONS.find((option) => option.mode === mode) ?? STAY_CONNECTED_OPTIONS[1]!
  ).label;
}

export function SettingsStayConnectedRouteScreen() {
  const gt = useGT();
  const m = useMessages();
  const insets = useSafeAreaInsets();
  const preferencesResult = useAtomValue(mobilePreferencesAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const preferencesReady = AsyncResult.isSuccess(preferencesResult) && !preferencesResult.waiting;
  const selected = AsyncResult.isSuccess(preferencesResult)
    ? (preferencesResult.value.stayConnected ?? DEFAULT_STAY_CONNECTED_MODE)
    : null;

  return (
    <SettingsScreen title={gt("Stay connected")}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-3 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        <SettingsSection title={gt("Stay connected in the background")}>
          {STAY_CONNECTED_OPTIONS.map((option, index) => (
            <SettingsChoiceRow
              key={option.mode}
              label={m(option.label)}
              description={m(option.description)}
              selected={selected === option.mode}
              separated={index > 0}
              disabled={!preferencesReady}
              onPress={() => {
                void savePreferences({ stayConnected: option.mode });
              }}
            />
          ))}
        </SettingsSection>
        <Text className="px-2 text-sm text-foreground-muted">
          {gt(
            "While your machines stay connected, Android shows a notification and the app uses some battery.",
          )}
        </Text>
      </ScrollView>
    </SettingsScreen>
  );
}
