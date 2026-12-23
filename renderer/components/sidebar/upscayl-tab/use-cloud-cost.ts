import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { desktopCreditsAtom } from "@/atoms/user-settings-atom";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import type { CloudEstimate, CloudEstimateResult } from "@common/types/types";

const ESTIMATE_LIFETIME = 5 * 60_000;

export function useCloudCost(enabled: boolean, settings: CloudEstimate | null) {
  const profile = useAtomValue(desktopCreditsAtom);

  const [attempt, setAttempt] = useState(0);

  const [quote, setQuote] = useState<{
    profile: typeof profile;
    settings: CloudEstimate | null;
    result: CloudEstimateResult | null;
    expiresAt: number;
  }>();

  useEffect(() => {
    if (!enabled) {
      setQuote(undefined);
      return;
    }

    let active = true;
    let expiry: ReturnType<typeof setTimeout>;

    const timer = setTimeout(async () => {
      try {
        const result: CloudEstimateResult = await window.electron.invoke(
          ELECTRON_COMMANDS.ESTIMATE_TASK_CREDITS,
          settings,
        );

        if (!active) return;

        const expiresAt = Date.now() + ESTIMATE_LIFETIME;
        setQuote({ profile, settings, result, expiresAt });

        // Expire idle quotes without polling Cloud in the background.
        expiry = setTimeout(() => {
          setQuote({ profile, settings, result: null, expiresAt });
        }, ESTIMATE_LIFETIME);
      } catch {
        if (active) setQuote({ profile, settings, result: null, expiresAt: 0 });
      }
    }, 400);

    return () => {
      active = false;

      clearTimeout(timer);
      clearTimeout(expiry);
    };
  }, [enabled, settings, profile, attempt]);

  const current = enabled && quote?.profile === profile ? quote : undefined;
  const matching = current?.settings === settings ? current : undefined;
  const stale = !!current?.expiresAt && current.expiresAt <= Date.now();

  const retry = () => {
    setQuote(undefined);
    setAttempt((value) => value + 1);
  };

  return {
    credits: stale ? undefined : matching?.result?.credits,
    tiers: stale ? undefined : current?.result?.enhancementCredits,
    failed: matching?.expiresAt === 0,
    expired: !!matching && stale,
    expiresAt: matching?.expiresAt,
    retry,
  };
}
