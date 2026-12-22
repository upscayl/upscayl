import { useEffect, useRef, useState } from "react";
import { useAtomValue } from "jotai";
import type { CloudHistoryItem } from "@common/types/types";
import { Button } from "../ui/button";
import { Columns2, LoaderCircle } from "lucide-react";
import { HistoryItem } from "@/atoms/history-atom";
import { viewTypeAtom } from "@/atoms/user-settings-atom";
import { cn } from "@/lib/utils";
import useTranslation from "../hooks/use-translation";
import LensViewer from "../main-content/lens-view";
import SliderView from "../main-content/slider-view";
import ToolBar from "../main-content/toolbar";
import { imageUrl, ImageSize, loadImageSize } from "./image-utils";

export const HistoryViewer = ({
  item,
  maximize,
  onMissing,
}: {
  item: HistoryItem | CloudHistoryItem;
  maximize: boolean;
  // Omitted when the view is fixed to the fullscreen preview.
  onMissing: () => void;
}) => {
  const t = useTranslation();
  const viewType = useAtomValue(viewTypeAtom);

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

  if (missingOutput || !upscaledImage) {
    return (
      <p role="alert" className="text-center">
        {t("Could not load the Cloud result.")}
      </p>
    );
  }

  const aspectRatio = sizes && sizes.after.width / sizes.after.height;

  // Maximized fills the viewport; otherwise the view is sized by the image so
  // the dialog can grow to fit it.
  const fillsViewport = maximize;

  return (
    <div className={cn("relative", fillsViewport ? "size-full" : "w-full")}>
      {cloud && (
        <div className="absolute bottom-[calc(100%+1rem)] left-0 z-10 flex max-w-[calc(100%-5rem)] items-center gap-2">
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
              setChosen(URL.createObjectURL(file));
            }}
          />

          <Button
            variant="secondary"
            size="sm"
            onClick={() => picker.current?.click()}
          >
            <Columns2 className="size-4" />
            {originalImage && !missingInput
              ? t("Change original")
              : t("Choose original to compare")}
          </Button>

          {missingInput && (
            <span role="alert" className="text-sm">
              {t("Could not load the original.")}
            </span>
          )}
        </div>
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
          {!originalImage || missingInput ? (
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
              afterLabel={isRemoveBackground ? t("After") : undefined}
            />
          )}
        </div>
      </div>

      {sizes && (
        <ToolBar
          zoomAmount={zoomAmount}
          setZoomAmount={setZoomAmount}
          resetImagePaths={() => {
            setZoomAmount("100");
          }}
          maximize={maximize}
          hasImage
          hasUpscayledImage={!isRemoveBackground}
          className="pb-0 lg:pb-4"
        />
      )}
    </div>
  );
};
