import { useEffect, useState } from "react";
import { useAtomValue } from "jotai";

import { desktopUserAtom } from "@/atoms/user-settings-atom";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import type { CloudHistoryCursor, CloudHistoryPage } from "@common/types/types";
import useTranslation from "../hooks/use-translation";
import { HistoryEmpty, HistoryGrid } from "./history-card";

export function CloudHistory() {
  const user = useAtomValue(desktopUserAtom);
  const t = useTranslation();

  if (!user) {
    return (
      <HistoryEmpty
        title={t("Log in to see your Cloud history")}
        description={t("Open the account menu and select Log In.")}
      />
    );
  }

  return <CloudTasks key={user.email} />;
}

function CloudTasks() {
  const t = useTranslation();

  const [cursors, setCursors] = useState<CloudHistoryCursor[]>([]);
  const [page, setPage] = useState<CloudHistoryPage & { number: number }>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    setError(false);

    window.electron
      .invoke(ELECTRON_COMMANDS.GET_CLOUD_HISTORY, cursors.at(-1))
      .then((data: CloudHistoryPage) => {
        if (!cancelled) setPage({ ...data, number: cursors.length });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [cursors]);

  const current = page?.number ?? 0;

  if (page && !page.items.length && !current) {
    return (
      <HistoryEmpty
        title={t("No Cloud history yet")}
        description={t("Finished images will show up here.")}
      />
    );
  }

  return (
    <HistoryGrid
      floatingPagination
      history={{
        items: page?.items ?? [],
        page: current,
        pageCount: current + (page?.next ? 2 : 1),
        gridKey: `cloud:${current}`,

        loading: !page && !error,
        error,

        retry: () => setCursors([...cursors]),

        goTo: (number) => {
          if (current !== cursors.length) return;

          if (number < current) setCursors(cursors.slice(0, number));
          else if (page?.next) setCursors([...cursors, page.next]);
        },
      }}
    />
  );
}
