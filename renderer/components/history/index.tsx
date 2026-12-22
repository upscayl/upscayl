import { useState } from "react";
import { HistoryIcon, RefreshCw } from "lucide-react";
import { useHistoryPage } from "@/atoms/history-atom";
import { Button } from "@/components/ui/button";
import useTranslation from "../hooks/use-translation";
import { ClearHistoryDialog } from "./clear-history-dialog";
import { HistoryGrid } from "./history-card";
import { CloudHistory } from "./cloud-history";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import { cn } from "@/lib/utils";
import { HistoryEntryKind } from "@common/types/types";
import { motion } from "motion/react";
import {
  ArrowDownWideNarrowIcon,
  ArrowUpNarrowWideIcon,
  CloudIcon,
  EraserIcon,
  FoldersIcon,
  LayoutGridIcon,
  SearchPlusIcon,
  Trash2Icon,
  useIconHover,
  type AnimatedIcon,
} from "@/components/animated-icons";

const FILTERS = [
  { key: "all", label: "All", icon: LayoutGridIcon },
  { key: "upscayl", label: "Upscayl", icon: SearchPlusIcon },
  { key: "batch-upscayl", label: "Batch Upscayl", icon: FoldersIcon },
  { key: "remove-background", label: "Background Remove", icon: EraserIcon },
  { key: "cloud", label: "Cloud", icon: CloudIcon },
] as const satisfies readonly {
  key: HistoryEntryKind | "all" | "cloud";
  label: string;
  icon: AnimatedIcon;
}[];

const SORTING = [
  { key: "newest", label: "Newest first", icon: ArrowDownWideNarrowIcon },
  { key: "oldest", label: "Oldest first", icon: ArrowUpNarrowWideIcon },
] as const satisfies readonly {
  key: string;
  label: string;
  icon: AnimatedIcon;
}[];

type Filter = (typeof FILTERS)[number]["key"];
type Sorting = (typeof SORTING)[number]["key"];

const History = () => {
  const [showClearDialog, setShowClearDialog] = useState(false);
  const t = useTranslation();

  // One hover handle per tab. Hook order stays fixed: the keys never change.
  const filterHovers: Record<Filter, ReturnType<typeof useIconHover>> = {
    all: useIconHover(),
    upscayl: useIconHover(),
    "batch-upscayl": useIconHover(),
    "remove-background": useIconHover(),
    cloud: useIconHover(),
  };

  const sortHovers: Record<Sorting, ReturnType<typeof useIconHover>> = {
    newest: useIconHover(),
    oldest: useIconHover(),
  };

  const clearHover = useIconHover();

  const [selectedFilter, setSelectedFilter] = useState<Filter>("all");
  const [selectedSorting, setSelectedSorting] = useState<Sorting>("newest");

  const cloud = selectedFilter === "cloud";
  const [cloudRevision, refreshCloud] = useState(0);

  const history = useHistoryPage(
    cloud ? "all" : selectedFilter,
    selectedSorting,
    undefined,
    !cloud,
  );

  return (
    <section className="flex size-full min-h-0 flex-col overflow-y-auto rounded-4xl border bg-secondary glass-panel">
      <header className="pt inline-flex items-center justify-between gap-3 p-3 pb-0">
        <div className="inline-flex gap-0.5 rounded-full border border-border/50 bg-card p-1">
          {FILTERS.map((filter) => {
            const isActive = filter.key === selectedFilter;

            return (
              <Tooltip key={filter.key}>
                <TooltipTrigger asChild>
                  <Button
                    {...filterHovers[filter.key].hoverProps}
                    role="tab"
                    aria-label={filter.label}
                    aria-selected={isActive}
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      if (!isActive) {
                        history.goTo(0);
                        setSelectedFilter(filter.key);
                      }
                    }}
                    className={cn(
                      "relative isolate rounded-full px-4 transition-colors duration-200 hover:bg-transparent!",
                      isActive
                        ? "text-secondary-foreground hover:text-secondary-foreground"
                        : "text-muted-foreground hover:text-muted-foreground",
                    )}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="filter-active-tab-highlight"
                        className="absolute inset-0 -z-10 rounded-full bg-muted"
                        transition={{
                          type: "spring",
                          stiffness: 500,
                          damping: 40,
                        }}
                      />
                    )}

                    <filter.icon
                      ref={filterHovers[filter.key].ref}
                      className="size-4"
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{filter.label}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        {cloud && (
          <div className="rounded-full bg-background p-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("Refresh")}
              title={t("Refresh")}
              onClick={() => refreshCloud((value) => value + 1)}
            >
              <RefreshCw className="size-4" />
            </Button>
          </div>
        )}

        <div className={cloud ? "hidden" : "inline-flex gap-2"}>
          <div className="inline-flex gap-1 rounded-full bg-background p-1">
            {SORTING.map((sort) => {
              const isActive = sort.key === selectedSorting;

              return (
                <Tooltip key={sort.key}>
                  <TooltipTrigger asChild>
                    <Button
                      {...sortHovers[sort.key].hoverProps}
                      role="tab"
                      aria-selected={isActive}
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        if (!isActive) {
                          history.goTo(0);
                          setSelectedSorting(sort.key);
                        }
                      }}
                      className={cn(
                        "relative isolate rounded-full px-4 transition-colors duration-200 hover:bg-transparent!",
                        isActive
                          ? "text-secondary-foreground hover:text-secondary-foreground"
                          : "text-muted-foreground hover:text-muted-foreground",
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sorting-active-tab-highlight"
                          className="absolute inset-0 -z-10 rounded-full bg-muted"
                          transition={{
                            type: "spring",
                            stiffness: 500,
                            damping: 40,
                          }}
                        />
                      )}

                      <sort.icon
                        ref={sortHovers[sort.key].ref}
                        className="size-4"
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{sort.label}</TooltipContent>
                </Tooltip>
              );
            })}
          </div>

          {history.items.length > 0 && (
            <div className="rounded-full bg-background p-1">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowClearDialog(true)}
                    {...clearHover.hoverProps}
                  >
                    <Trash2Icon ref={clearHover.ref} className="size-4" />
                    <span className="sr-only">{t("Clear all")}</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("Clear all")}</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col p-3">
        {cloud ? (
          <CloudHistory key={cloudRevision} />
        ) : !history.loading && !history.error && history.items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <HistoryIcon
                className="size-7"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <p className="text-base font-semibold">{t("No history yet")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("Finished images will show up here.")}
            </p>
          </div>
        ) : (
          <HistoryGrid history={history} />
        )}
      </div>

      <ClearHistoryDialog
        open={showClearDialog}
        onOpenChange={setShowClearDialog}
      />
    </section>
  );
};

export default History;
