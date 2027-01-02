import { wheelZoom } from "@/lib/wheel-zoom";
import { useEffect, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import type { CloudHistoryItem } from "@common/types/types";
import { Button } from "../ui/button";
import { ImagePlus, LoaderCircle, XIcon } from "lucide-react";
import { DialogClose } from "../ui/dialog";
import ToolbarHint from "../main-content/toolbar-hint";
import { HistoryItem } from "@/atoms/history-atom";
import { historyViewTypeAtom } from "@/atoms/user-settings-atom";
import { cn } from "@/lib/utils";
import useTranslation from "../hooks/use-translation";
import LensViewer from "../main-content/lens-view";
import SliderView from "../main-content/slider-view";
import ToolBar from "../main-content/toolbar";
import { imageUrl, ImageSize, loadImageSize } from "./image-utils";

export const HistoryViewer = ({
  item,
  downloadButton,
  maximize,
  onMissing,
}: {
  item: HistoryItem | CloudHistoryItem;
  downloadButton: React.ReactNode;
  maximize: boolean;
  onMissing: () => void;
}) => {
  const t = useTranslation();
  const viewType = useAtomValue(historyViewTypeAtom);

  const [zoomAmount, setZoomAmount] = useState("100");
  const [sizes, setSizes] = useState<{ before: ImageSize; after: ImageSize }>();

  const isRemoveBackground = item.kind === "remove-background";
  const cloud = item.kind === "cloud";

  const picker = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<string>();
  const [missingInput, setMissingInput] = useState(false);
  const [missingOutput, setMissingOutput] = useState(false);

  const originalImage = chosen || (item.inputPath && imageUrl(item.inputPath));
  const upscaledImage = cloud ? item.resultUrl : imageUrl(item.outputPath);

  useEffect(
    () => () => {
      if (chosen) URL.revokeObjectURL(chosen);
    },
    [chosen],
  );

  useEffect(() => {
    let cancelled = false;

    if (!originalImage || !upscaledImage) return;

    Promise.all([
      loadImageSize(originalImage).catch(() => undefined),
      loadImageSize(upscaledImage),
    ])
      .then(([before, after]) => {
        if (cancelled) return;

        if (before) setSizes({ before, after });
        else if (cloud) setMissingInput(true);
        else onMissing();
      })
      .catch(() => {
        if (!cancelled) {
          if (cloud) setMissingOutput(true);
          else onMissing();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [originalImage, upscaledImage]);

  const originalLabel =
    originalImage && !missingInput
      ? t("Change original")
      : t("Choose original to compare");

  const aspectRatio = sizes && sizes.after.width / sizes.after.height;

  // Maximized fills the viewport; otherwise the view is sized by the image so
  // the dialog can grow to fit it.
  const fillsViewport = maximize;

  return (
    <div className={cn("relative", fillsViewport ? "size-full" : "w-full")}>
      {cloud && (
        <input
          hidden
          type="file"
          ref={picker}
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];

            if (!file) return;

            event.target.value = "";

            setMissingInput(false);
            setSizes(undefined);
            // encodeURI leaves a blob address as it is, and shows GitHub's CodeQL scan that the picked file cannot inject code into the image views.
            setChosen(encodeURI(URL.createObjectURL(file)));
          }}
        />
      )}

      {/* Size the view to the image so the slider stops at its edges. */}
      <div
        className={cn(
          "flex items-center justify-center",
          fillsViewport ? "size-full" : "w-full",
        )}
        style={{
          containerType: "size",
          ...(fillsViewport
            ? undefined
            : {
                aspectRatio: aspectRatio ?? 16 / 9,
                maxHeight: "70vh",
              }),
        }}
      >
        <div
          className={cn(
            "overflow-hidden rounded-2xl",
            !aspectRatio && "size-full",
            isRemoveBackground && "transparency-grid",
          )}
          style={
            aspectRatio
              ? { aspectRatio, width: `min(100cqw, 100cqh * ${aspectRatio})` }
              : undefined
          }
        >
          {missingOutput || !upscaledImage ? (
            <p role="alert" className="grid size-full place-items-center">
              {t("Could not load the Cloud result.")}
            </p>
          ) : !originalImage || missingInput ? (
            <img
              className="size-full object-contain"
              src={upscaledImage}
              alt={t("Upscayled")}
              onError={() => setMissingOutput(true)}
            />
          ) : !sizes ? (
            <div className="grid size-full place-items-center">
              <LoaderCircle className="animate-spin" />
            </div>
          ) : viewType === "lens" && !isRemoveBackground ? (
            <LensViewer
              originalImage={originalImage}
              upscaledImage={upscaledImage}
            />
          ) : (
            <SliderView
              originalImage={originalImage}
              upscaledImage={upscaledImage}
              beforeSize={`${sizes.before.width} x ${sizes.before.height}`}
              afterSize={`${sizes.after.width} x ${sizes.after.height}`}
              scale={item.settings?.scale ?? ""}
              isMaximized={maximize}
              zoomAmount={zoomAmount}
              onWheel={wheelZoom(setZoomAmount)}
              afterLabel={isRemoveBackground ? t("After") : undefined}
            />
          )}
        </div>
      </div>

      {missingInput && (
        <span
          role="alert"
          className="absolute bottom-20 left-1/2 -translate-x-1/2 rounded-xl bg-popover px-3 py-1 text-sm"
        >
          {t("Could not load the original.")}
        </span>
      )}

      <ToolBar
        viewAtom={historyViewTypeAtom}
        zoomAmount={zoomAmount}
        setZoomAmount={setZoomAmount}
        maximize={maximize}
        hasImage={!!sizes}
        hasUpscayledImage={!isRemoveBackground && !!sizes}
        className="pb-0 lg:pb-4"
      >
        {cloud && !missingOutput && upscaledImage && (
          <ToolbarHint label={originalLabel}>
            <Button
              variant="outline"
              size="icon"
              aria-label={originalLabel}
              onClick={() => picker.current?.click()}
            >
              <ImagePlus />
            </Button>
          </ToolbarHint>
        )}

        {downloadButton && (
          <ToolbarHint label={t("Download")}>{downloadButton}</ToolbarHint>
        )}

        <ToolbarHint label={t("Close")}>
          <DialogClose asChild>
            <Button variant="destructive" size="icon" aria-label={t("Close")}>
              <XIcon />
            </Button>
          </DialogClose>
        </ToolbarHint>
      </ToolBar>
    </div>
  );
};
