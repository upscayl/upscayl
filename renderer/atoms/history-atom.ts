import { atom, useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import type {
  DeleteHistoryTarget,
  HistoryItem,
  HistoryQuery,
} from "@common/types/types";

export type { HistoryItem };
export const historyRevisionAtom = atom(0);

export const thumbnailUrl = (item: HistoryItem) =>
  `history-thumbnail://run/${item.id}?${item.createdAt}`;

export const deleteHistoryAtom = atom(
  null,
  (_, set, payload: DeleteHistoryTarget) => {
    window.electron.send(ELECTRON_COMMANDS.DELETE_HISTORY_ENTRY, payload);
    set(historyRevisionAtom, (value) => value + 1);
  },
);

export const clearHistoryAtom = atom(null, (_, set) => {
  set(deleteHistoryAtom, { mode: "all" });
});

type Page = { items: HistoryItem[]; pageCount: number };

export function useHistoryPage(
  filter: HistoryQuery["filter"],
  sorting: HistoryQuery["sorting"],
  batchId?: string,
  active = true,
) {
  const revision = useAtomValue(historyRevisionAtom);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<Page & { gridKey: string }>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) {
      return;
    }
    let cancelled = false;
    setError(false);
    const query: HistoryQuery = { filter, sorting, page, batchId };
    window.electron
      .invoke(ELECTRON_COMMANDS.GET_HISTORY_ENTRIES, query)
      .then((data: Page) => {
        if (cancelled) {
          return;
        }
        if (!Array.isArray(data?.items) || !Number.isInteger(data.pageCount)) {
          setError(true);
          return;
        }
        if (page && !data.items.length) {
          setPage(Math.max(0, data.pageCount - 1));
          return;
        }
        setResult({ ...data, gridKey: `${filter}:${sorting}:${page}` });
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [active, filter, sorting, batchId, page, revision, attempt]);

  return {
    items: result?.items ?? [],
    gridKey: result?.gridKey,
    pageCount: result?.pageCount ?? 0,
    page,
    loading: !result && !error,
    error,
    retry: () => setAttempt((value) => value + 1),
    goTo: setPage,
  };
}
