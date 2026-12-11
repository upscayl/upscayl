import { useAtomValue } from "jotai";
import { localeAtom, translationAtom } from "@/atoms/translations-atom";
import { userStatsAtom } from "@/atoms/user-settings-atom";
import CountUp from "../ui/count-up";
import { DrawerHeader, DrawerTitle } from "../ui/drawer";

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

const INTL_LOCALES: Record<string, string> = { ptBR: "pt-BR", caVAL: "ca" };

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

const StatNumber = ({ value }: { value: number }) => (
  <CountUp
    from={0}
    to={value}
    separator=","
    direction="up"
    duration={1}
    className="count-up-text"
    delay={0}
  />
);

const StatsOverview = () => {
  const t = useAtomValue(translationAtom);
  const locale = useAtomValue(localeAtom);
  const userStats = useAtomValue(userStatsAtom);

  const counts = [
    { label: t("Images"), value: userStats.imageUpscayls },
    { label: t("Batches"), value: userStats.batchUpscayls },
    { label: t("Double"), value: userStats.doubleUpscayls },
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
    <>
      <DrawerHeader>
        <DrawerTitle className="px-2 pt-2 text-start text-sm font-medium text-muted-foreground">
          {t("Your activity")}
        </DrawerTitle>
      </DrawerHeader>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-5">
        {userStats.totalUpscayls === 0 ? (
          <div className="py-8 text-center">
            <p className="text-base font-semibold">{t("No upscayls yet")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("Your stats will show up here.")}
            </p>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-border">
            <div className="pb-4">
              <p className="text-5xl font-semibold tracking-tight">
                <StatNumber value={userStats.totalUpscayls} />
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("Total Upscayls")}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 py-4">
              {counts.map(({ label, value }) => (
                <div key={label}>
                  <p className="text-xl font-semibold tracking-tight">
                    <StatNumber value={value} />
                  </p>
                  <p className="text-xs text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>

            <dl className="flex flex-col gap-2 pt-4 text-xs">
              {details.map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </>
  );
};

export default StatsOverview;
