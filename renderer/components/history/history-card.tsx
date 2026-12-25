import { memo, useState, type CSSProperties } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { motion, useReducedMotion, type Variants } from "motion/react";
import { reduceAnimationsAtom } from "@/atoms/user-settings-atom";
import dayjs from "dayjs";
import { toast } from "sonner";
import type { CloudHistoryItem } from "@common/types/types";
import {
  HistoryIcon,
  LoaderCircleIcon,
  FolderIcon,
  ImageOffIcon,
  FolderSearchIcon,
  SquareArrowOutUpRightIcon,
  TrashIcon,
} from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import getFilenameFromPath from "@common/get-file-name";
import {
  HistoryItem,
  deleteHistoryAtom,
  thumbnailUrl,
  useHistoryPage,
} from "@/atoms/history-atom";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import useTranslation from "../hooks/use-translation";
import { HistoryViewer } from "./history-viewer";
import { imageUrl } from "./image-utils";
import { Separator } from "../ui/separator";
import { DownloadIcon, useIconHover } from "../animated-icons";

const cardEntrance: Variants = {
  hidden: { opacity: 0, transform: "translateY(56px)" },
  visible: {
    opacity: 1,
    transform: "translateY(0px)",
    transition: {
      opacity: { duration: 0.32, ease: "easeOut" },
      transform: { duration: 0.6, ease: [0.22, 1.12, 0.36, 1] },
    },
  },
};

function pageNumbers(page: number, count: number) {
  if (count <= 7) {
    return Array.from({ length: count }, (_, i) => i);
  }
  const last = count - 1;
  if (page <= 3) {
    return [0, 1, 2, 3, 4, null, last];
  }
  if (page >= last - 3) {
    return [0, null, last - 4, last - 3, last - 2, last - 1, last];
  }
  return [0, null, page - 1, page, page + 1, null, last];
}

export function HistoryEmpty({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <HistoryIcon className="size-7" strokeWidth={1.8} aria-hidden="true" />
      </div>

      <p className="text-base font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

const cardClass = "overflow-hidden rounded-3xl border border-border/40 bg-card";

export function HistoryGrid({
  history,
  batch = false,
}: {
  history: Omit<ReturnType<typeof useHistoryPage>, "items" | "goTo"> & {
    items: (HistoryItem | CloudHistoryItem)[];
    goTo: (page: number) => void;
  };
  batch?: boolean;
}) {
  const t = useTranslation();

  const reduceAnimations = useAtomValue(reduceAnimationsAtom);
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = batch || reduceAnimations || !!prefersReducedMotion;

  const [selected, select] = useState<string | number | null>(null);
  const { items, page, pageCount, goTo, error, retry, loading } = history;

  const gridClass = cn(
    "grid content-start overflow-clip",
    batch
      ? "grid-cols-2 gap-2.5 p-0.5 sm:grid-cols-3"
      : "gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4",
  );

  if (error) {
    return (
      <Button className="m-auto" onClick={retry}>
        {t("Try again")}
      </Button>
    );
  }

  if (loading) {
    return (
      <div
        role="status"
        aria-label={t("Loading history")}
        className={cn(gridClass, "min-h-0 flex-1", !batch && "p-2 pt-17")}
      >
        {Array.from({ length: 12 }, (_, index) => (
          <div key={index} className={cardClass} aria-hidden="true">
            <Skeleton
              className={cn(
                "aspect-10/7 rounded-none bg-foreground/10",
                reduceMotion && "animate-none",
              )}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div
        key={history.gridKey}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain",
          !batch && "scroll-pt-17 p-2 pt-17",
          !batch && pageCount > 1 && "scroll-pb-20 pb-20",
        )}
      >
        <motion.div
          initial={reduceMotion ? false : "hidden"}
          animate="visible"
          variants={{
            visible: {
              transition: {
                delayChildren: (index) => Math.min(index, 8) * 0.05,
              },
            },
          }}
          className={cn(gridClass, "min-h-full")}
        >
          {items.map((item) => {
            const id = item.batchCount > 1 ? item.batchId : item.id;

            return (
              <HistoryCard
                key={
                  item.batchCount > 1
                    ? item.batchId
                    : `${item.id}:${item.createdAt}`
                }
                item={item}
                reduceMotion={reduceMotion}
                open={selected === id}
                select={select}
              />
            );
          })}
        </motion.div>
      </div>

      {pageCount > 1 && (
        <Pagination
          aria-label={t("History")}
          className={cn(
            "@container",
            !batch
              ? "pointer-events-none absolute inset-x-0 bottom-4 z-10"
              : "shrink-0 pt-3",
          )}
        >
          <PaginationContent
            className={cn(
              "rounded-full border border-border/50 p-1",
              !batch
                ? "pointer-events-auto bg-popover/75 shadow-lg backdrop-blur-xl"
                : "bg-card",
            )}
          >
            <PaginationItem>
              <PaginationPrevious
                text={t("Back")}
                disabled={page === 0}
                onClick={() => goTo(page - 1)}
              />
            </PaginationItem>

            {pageNumbers(page, pageCount).map((number, index) => (
              <PaginationItem key={number ?? `gap-${index}`}>
                {number === null ? (
                  <PaginationEllipsis />
                ) : (
                  <PaginationLink
                    isActive={number === page}
                    className="tabular-nums aria-[current=page]:bg-background aria-[current=page]:shadow-sm"
                    onClick={() => {
                      if (number !== page) {
                        goTo(number);
                      }
                    }}
                  >
                    {number + 1}
                  </PaginationLink>
                )}
              </PaginationItem>
            ))}

            <PaginationItem>
              <PaginationNext
                text={t("Next")}
                disabled={page === pageCount - 1}
                onClick={() => goTo(page + 1)}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </>
  );
}

function BatchGrid({ batchId }: { batchId: string }) {
  const history = useHistoryPage("batch-upscayl", "newest", batchId);

  return <HistoryGrid history={history} batch />;
}

const HistoryCard = memo(function HistoryCard({
  item,
  reduceMotion,
  open,
  select,
}: {
  item: HistoryItem | CloudHistoryItem;
  reduceMotion: boolean;
  open: boolean;
  select: (id: string | number | null) => void;
}) {
  const t = useTranslation();
  const remove = useSetAtom(deleteHistoryAtom);

  const [imageState, setImageState] = useState<"loading" | "ready" | "missing">(
    "loading",
  );
  const [downloading, setDownloading] = useState(false);
  const downloadHover = useIconHover();

  const cloud = item.kind === "cloud";
  const missing = imageState === "missing" || (cloud && !item.thumbnail);
  const disabled = cloud ? !item.resultUrl : missing;

  const isBatch = item.batchCount > 1;
  const { batchId } = item;
  const targetPath = !cloud && item.outputPath;
  const isRemoveBackground = !isBatch && item.kind === "remove-background";

  const title = cloud
    ? item.name
    : isBatch
      ? `${t("Batch Upscayl")} · ${item.batchCount}`
      : getFilenameFromPath(item.inputPath);

  const date = new Date(item.createdAt).toLocaleString();

  const kindLabel = {
    cloud: t("Cloud"),
    upscayl: t("Upscayl"),
    "double-upscayl": t("Double Upscayl"),
    "batch-upscayl": t("Batch Upscayl"),
    "remove-background": t("Remove background"),
  }[item.kind];

  const details = (() => {
    // Remove-background entries have no model or scale.
    const model = item.settings?.model;

    if (!model) {
      return [];
    }

    const shortModel = model.replace(/-x?\d+(x|plus)?.*$/i, "") || model;

    return [
      shortModel.replace("-", " "),
      item.settings.scale && `${item.settings.scale}x`,
    ].filter(Boolean);
  })();

  const summary = [isBatch ? date : null, ...details]
    .filter(Boolean)
    .join(" · ");

  const openItem = () =>
    targetPath &&
    window.electron.send(ELECTRON_COMMANDS.OPEN_FOLDER, targetPath);

  const showItem = () =>
    targetPath &&
    window.electron.send(ELECTRON_COMMANDS.SHOW_IN_FOLDER, targetPath);

  const dialogStyle: CSSProperties = isBatch
    ? {
        display: "flex",
        flexDirection: "column",
        gap: "0.75rem",
        padding: "0.875rem",
        maxWidth: "48rem",
        maxHeight: "80vh",
        borderRadius: "1rem",
        backgroundColor: "color-mix(in oklab, var(--popover) 88%, transparent)",
        backdropFilter: "blur(24px)",
        WebkitBackdropFilter: "blur(24px)",
      }
    : {
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
        padding: "1rem",
        width: "100vw",
        height: "100vh",
        maxWidth: "none",
        borderRadius: 0,
      };

  const removeItem = () => {
    if (cloud) return;

    if (isBatch && batchId) {
      remove({ mode: "batch", batch_id: batchId });
    } else {
      remove({ mode: "single", id: item.id });
    }
  };

  const downloadButton = cloud && item.resultUrl && (
    <Button
      variant={open ? "outline" : "ghost"}
      size={open ? "icon" : "icon-sm"}
      title={open ? undefined : t("Download")}
      aria-label={`${t("Download")} ${title}`}
      className={
        open
          ? undefined
          : "bg-black/40 text-white backdrop-blur-md hover:bg-black/60 hover:text-white"
      }
      disabled={downloading}
      {...downloadHover.hoverProps}
      onClick={async () => {
        setDownloading(true);

        try {
          await window.electron.invoke(
            ELECTRON_COMMANDS.DOWNLOAD_CLOUD_RESULT,
            {
              taskId: item.taskId,
              index: item.index,
            },
          );
        } catch {
          toast.error(t("Could not download the Cloud result."));
        } finally {
          setDownloading(false);
        }
      }}
    >
      {downloading ? (
        <LoaderCircleIcon className="size-4 animate-spin" />
      ) : (
        <DownloadIcon ref={downloadHover.ref} className="size-4" />
      )}
    </Button>
  );

  return (
    <motion.div variants={cardEntrance} className={cardClass}>
      <div
        className="group relative overflow-hidden bg-card shadow-sm transition-all duration-300 hover:ring-primary/40"
        style={{ clipPath: "inset(0 round 0.5rem)", isolation: "isolate" }}
      >
        <button
          type="button"
          disabled={disabled}
          // A single image opens straight into the fullscreen preview; the dialog
          // is only there to browse a batch.
          aria-label={cloud ? `${title} · ${t(item.status)}` : title}
          onClick={() => select(isBatch ? batchId : item.id)}
          className="block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div
            className={cn(
              "relative aspect-10/7 overflow-hidden bg-muted/40",
              isRemoveBackground && "transparency-grid",
            )}
          >
            {isBatch ? (
              <div className="flex size-full items-center justify-center bg-linear-to-br from-primary/15 to-transparent text-primary">
                <FolderIcon
                  className="size-12"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </div>
            ) : missing ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
                {cloud && item.status === "Processing" ? (
                  <LoaderCircleIcon className="size-8 animate-spin" />
                ) : (
                  <ImageOffIcon className="size-8" aria-hidden="true" />
                )}
                {cloud
                  ? item.status === "Completed"
                    ? t("Preview unavailable")
                    : t(item.status)
                  : t("File not found")}
              </div>
            ) : (
              <>
                {imageState === "loading" && (
                  <Skeleton
                    aria-hidden
                    className={cn(
                      "absolute inset-0 rounded-none bg-foreground/10",
                      reduceMotion && "animate-none",
                    )}
                  />
                )}
                <img
                  src={cloud ? item.thumbnail : thumbnailUrl(item)}
                  referrerPolicy="no-referrer"
                  decoding="async"
                  alt={title}
                  loading="lazy"
                  draggable={false}
                  onLoad={() => setImageState("ready")}
                  onError={({ currentTarget }) => {
                    if (
                      !cloud &&
                      currentTarget.src.startsWith("history-thumbnail:")
                    ) {
                      currentTarget.src = imageUrl(item.outputPath);
                    } else {
                      setImageState("missing");
                    }
                  }}
                  className={cn(
                    "size-full",
                    !reduceMotion && "transition-opacity duration-200 ease-out",
                    imageState === "loading" && "opacity-0",
                    isRemoveBackground ? "object-contain p-3" : "object-cover",
                  )}
                />
              </>
            )}
          </div>
        </button>

        {isBatch ? (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-background py-1 pr-3 pl-1 text-sm font-medium">
            <div className="rounded-full bg-primary p-1 text-primary-foreground">
              <FolderIcon className="size-4" />
            </div>
            {item.batchCount} Images
          </div>
        ) : (
          kindLabel && (
            <>
              <div className="absolute top-2 left-3 z-1 font-semibold text-white drop-shadow-sm">
                {dayjs(item.createdAt).format("DD.MM.YYYY")}
              </div>

              <div className="pointer-events-none absolute inset-x-0 top-0 h-[20%] bg-linear-to-b from-black/80 via-black/40 to-transparent" />
            </>
          )
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-2 bg-linear-to-t from-black/80 via-black/40 to-transparent px-4 pt-10 pb-3 text-white opacity-0 transition-opacity duration-200 group-focus-within:opacity-100 group-hover:opacity-100">
          <p className="truncate text-sm font-semibold capitalize">{title}</p>
          <p className="mt-0.5 truncate text-xs text-white/70 capitalize">
            {summary}
          </p>
        </div>

        <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
          {cloud ? (
            !open && downloadButton
          ) : (
            <>
              {!isBatch && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={missing}
                  aria-label={t("Open image")}
                  className="bg-black/40 text-white backdrop-blur-md hover:bg-black/60 hover:text-white"
                  onClick={openItem}
                >
                  <SquareArrowOutUpRightIcon className="size-4" />
                </Button>
              )}

              <Button
                variant="ghost"
                size="icon-sm"
                disabled={missing}
                aria-label={t("Show in folder")}
                className="bg-black/40 text-white backdrop-blur-md hover:bg-black/60 hover:text-white"
                onClick={showItem}
              >
                <FolderSearchIcon className="size-4" />
              </Button>

              <Button
                variant="ghost"
                size="icon-sm"
                disabled={isBatch && !batchId}
                aria-label={t("Remove from history")}
                className="bg-black/40 text-white backdrop-blur-md hover:bg-destructive hover:text-white"
                onClick={removeItem}
              >
                <TrashIcon className="size-4" />
              </Button>
            </>
          )}
        </div>

        {open && (
          <Dialog open onOpenChange={() => select(null)}>
            <DialogContent
              showCloseButton={false}
              onOpenAutoFocus={(event) => {
                if (isBatch || !(event.currentTarget instanceof HTMLElement))
                  return;

                // Keep initial focus off toolbar buttons so their tooltips stay closed.
                event.preventDefault();
                event.currentTarget.focus();
              }}
              style={dialogStyle}
              resize={
                isBatch
                  ? {
                      id: "history-batch",
                      minSize: { width: 480, height: 320 },
                    }
                  : undefined
              }
              overlayClassName={batchId ? "animate-none!" : undefined}
              className={cn(
                "max-h-screen overflow-hidden",
                isBatch && "shadow-2xl",
                batchId && "animate-none!",
              )}
            >
              <div className={isBatch ? "min-w-0 shrink-0 pl-1" : "sr-only"}>
                <DialogTitle
                  className={cn(
                    "truncate font-semibold",
                    isBatch ? "text-sm" : "text-base",
                  )}
                >
                  {title}
                </DialogTitle>

                <DialogDescription
                  className={cn(
                    "mt-0.5 truncate text-xs",
                    isBatch && "text-muted-foreground",
                  )}
                >
                  {isBatch
                    ? summary
                    : [kindLabel, date, ...details].join(" · ")}
                </DialogDescription>
              </div>

              {isBatch && <Separator />}

              <div className={cn("min-h-0 flex-1", isBatch && "flex flex-col")}>
                {isBatch ? (
                  <BatchGrid batchId={batchId} />
                ) : (
                  <HistoryViewer
                    item={item}
                    downloadButton={downloadButton}
                    maximize
                    onMissing={() => {
                      setImageState("missing");
                      select(null);
                    }}
                  />
                )}
              </div>

              {isBatch && (
                <DialogFooter className="mt-0 mb-0 shrink-0 py-0">
                  <div className="flex shrink-0 gap-1">
                    <DialogClose asChild>
                      <Button variant="secondary">{t("Close")}</Button>
                    </DialogClose>
                    <Button onClick={showItem}>
                      <FolderSearchIcon className="size-4" />
                      {t("Show in folder")}
                    </Button>
                  </div>
                </DialogFooter>
              )}
            </DialogContent>
          </Dialog>
        )}
      </div>
    </motion.div>
  );
});
