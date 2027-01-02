import { useAtomValue } from "jotai";
import { localeAtom, translationAtom } from "@/atoms/translations-atom";
import { userStatsAtom } from "@/atoms/user-settings-atom";
import { InfoOverview, StatNumber } from "./info-drawer";

const formatDuration = (seconds: number): string => {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}m ${remainingSeconds.toFixed(0)}s`;
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
};

const INTL_LOCALES: Record<string, string> = {
  ptBR: "pt-BR",
  caVAL: "ca",
  zhTW: "zh-TW",
};

const formatTimeAgo = (timestamp: number, locale: string) => {
  const formatter = new Intl.RelativeTimeFormat(
    INTL_LOCALES[locale] ?? locale,
    { numeric: "auto" },
  );
  const minutes = Math.round((timestamp - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
};

const StatsOverview = () => {
  const t = useAtomValue(translationAtom);
  const locale = useAtomValue(localeAtom);
  const userStats = useAtomValue(userStatsAtom);

  const counts = [
    {
      label: t("Images"),
      value: <StatNumber value={userStats.imageUpscayls} />,
    },
    {
      label: t("Batches"),
      value: <StatNumber value={userStats.batchUpscayls} />,
    },
    {
      label: t("Double"),
      value: <StatNumber value={userStats.doubleUpscayls} />,
    },
  ];
  const details = [
    {
      label: t("Average Upscayl Time"),
      value: formatDuration(userStats.averageUpscaylTime / 1000),
    },
    {
      label: t("Last Upscayl Duration"),
      value: formatDuration(userStats.lastUpscaylDuration / 1000),
    },
    {
      label: t("Last Used At"),
      value: userStats.lastUsedAt
        ? formatTimeAgo(userStats.lastUsedAt, locale)
        : "—",
    },
  ];

  return (
    <InfoOverview
      title={t("Your activity")}
      empty={
        userStats.totalUpscayls === 0
          ? {
              title: t("No upscayls yet"),
              description: t("Your stats will show up here."),
            }
          : null
      }
      hero={{
        label: t("Total Upscayls"),
        value: <StatNumber value={userStats.totalUpscayls} />,
      }}
      counts={counts}
      details={details}
    />
  );
};

export default StatsOverview;
