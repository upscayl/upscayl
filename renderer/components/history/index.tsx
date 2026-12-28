import { useState } from "react";
import { useAtomValue } from "jotai";
import { RefreshCw } from "lucide-react";
import { useHistoryPage } from "@/atoms/history-atom";
import {
  desktopUserAtom,
  sidenavExpandedAtom,
} from "@/atoms/user-settings-atom";
import { Button } from "@/components/ui/button";
import useTranslation from "../hooks/use-translation";
import { ClearHistoryDialog } from "./clear-history-dialog";
import { HistoryEmpty, HistoryGrid } from "./history-card";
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
  { key: "cloud", label: "Cloud", icon: CloudIcon },
  { key: "all", label: "All", icon: LayoutGridIcon },
  { key: "upscayl", label: "Upscayl", icon: SearchPlusIcon },
  { key: "batch-upscayl", label: "Batch Upscayl", icon: FoldersIcon },
  { key: "remove-background", label: "Background Remove", icon: EraserIcon },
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

const toolbarClass =
  "rounded-full border border-border/50 bg-popover/75 p-1 shadow-lg backdrop-blur-xl";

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
  const user = useAtomValue(desktopUserAtom);
  const showLabels = useAtomValue(sidenavExpandedAtom);
  const [cloudRevision, refreshCloud] = useState(0);

  const history = useHistoryPage(
    cloud ? "all" : selectedFilter,
    selectedSorting,
    undefined,
    !cloud,
  );

  return (
    <section className="relative flex size-full min-h-0 flex-col overflow-hidden rounded-4xl border bg-secondary glass-panel">
      <header className="@container pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 p-2 *:pointer-events-auto">
        <div
          data-slot="history-toolbar"
          className={cn("inline-flex gap-0.5", toolbarClass)}
        >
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
                      showLabels && "@4xl:w-auto @4xl:gap-1.5 @4xl:px-3",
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
                    {showLabels && (
                      <span className="hidden whitespace-nowrap @4xl:inline">
                        {filter.label}
                      </span>
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{filter.label}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        {cloud && user && (
          <div data-slot="history-toolbar" className={toolbarClass}>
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
          <div
            data-slot="history-toolbar"
            className={cn("inline-flex gap-1", toolbarClass)}
          >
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
            <div data-slot="history-toolbar" className={toolbarClass}>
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

      <div className="relative flex min-h-0 flex-1 flex-col">
        {cloud ? (
          <CloudHistory key={cloudRevision} />
        ) : !history.loading && !history.error && history.items.length === 0 ? (
          <HistoryEmpty
            title={t("No history yet")}
            description={t("Finished images will show up here.")}
          />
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
