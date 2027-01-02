import {
  FolderIcon,
  MaximizeIcon,
  useIconHover,
} from "@/components/animated-icons";
import useTranslation from "@/components/hooks/use-translation";
import type { ModelDetailsPanelProps } from "@/types/model-selection";
import ExampleButtons from "./example-buttons";
import ModelImageComparison from "./model-image-comparison";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";

const ModelDetailsPanel = ({
  mode,
  modelName,
  modelDescription,
  previewPaths,
  hasPreview,
  isBeforePreviewUnavailable,
  isAfterPreviewUnavailable,
  onPreviewUnavailable,
  onZoom,
  showExamples,
  example,
  onExampleChange,
}: ModelDetailsPanelProps) => {
  const t = useTranslation();
  const maximizeHover = useIconHover();
  const folderHover = useIconHover();

  return (
    <ScrollArea className="h-full min-h-0 min-w-0 flex-1 pr-3">
      {previewPaths ? (
        <div className="flex flex-col gap-3">
          <div className="relative">
            <ModelImageComparison
              beforeSrc={previewPaths.before}
              afterSrc={previewPaths.after}
              beforeAlt={`${modelName} ${t("Before")}`}
              afterAlt={`${modelName} ${t("After")}`}
              beforeLabel={t("Before")}
              afterLabel={t("After")}
              isBeforeUnavailable={isBeforePreviewUnavailable}
              isAfterUnavailable={isAfterPreviewUnavailable}
              className="aspect-video min-h-0 rounded-[1.2rem] bg-card ring-1 ring-border/80"
              onPreviewUnavailable={onPreviewUnavailable}
            />
            {hasPreview && (
              <Button
                className="absolute top-2 right-2 z-20"
                size="icon-sm"
                onClick={onZoom}
                {...maximizeHover.hoverProps}
              >
                <MaximizeIcon ref={maximizeHover.ref} className="size-4" />
              </Button>
            )}
          </div>

          {showExamples && (
            <ExampleButtons
              example={example}
              onExampleChange={onExampleChange}
            />
          )}

          <div className="w-full">
            <h3 className="pt-1 text-xs font-medium text-muted-foreground">
              Information
            </h3>

            <div className="mt-2 divide-y divide-border/50">
              <div className="flex items-center justify-between gap-4 py-2 text-xs">
                <span className="text-muted-foreground">Model Type</span>
                <span className="flex items-center gap-2 text-foreground">
                  {mode === "cloud" ? "Cloud model" : "Built-in model"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 py-2 text-xs">
                <span className="text-muted-foreground">Scale support</span>
                <span className="text-foreground">4x</span>
              </div>

              <div className="flex items-center justify-between gap-4 py-2 text-xs">
                <span className="shrink-0 text-muted-foreground">Preview</span>
                <p className="truncate text-right text-foreground">
                  {hasPreview
                    ? "Bundled before and after comparison"
                    : "Comparison preview unavailable"}
                </p>
              </div>

              <div className="flex items-start justify-between gap-4 py-2 text-xs">
                <span className="whitespace-nowrap text-muted-foreground">
                  Recommended for
                </span>
                <p className="text-end text-foreground">{modelDescription}</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="w-full">
          <h3 className="pt-1 text-xs font-medium text-muted-foreground">
            Information
          </h3>

          <div className="mt-2 divide-y divide-border/50">
            <div
              className="flex items-center justify-between gap-4 py-2 text-xs"
              {...folderHover.hoverProps}
            >
              <span className="text-muted-foreground">Model Type</span>
              <span className="flex items-center gap-2 text-foreground">
                <FolderIcon
                  ref={folderHover.ref}
                  className="size-4 text-primary"
                />
                Custom model
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 py-2 text-xs">
              <span className="text-muted-foreground">Preview</span>
              <span className="text-foreground">No bundled preview</span>
            </div>

            <div className="flex items-center justify-between gap-4 py-2 text-xs">
              <span className="shrink-0 text-muted-foreground">Selection</span>
              <p className="truncate text-right text-foreground">
                Imported models use the filename shown in the list.
              </p>
            </div>

            <div className="flex items-start justify-between gap-4 py-2 text-xs">
              <span className="whitespace-nowrap text-muted-foreground">
                Description
              </span>
              <p className="text-end text-foreground">{modelDescription}</p>
            </div>
          </div>
        </div>
      )}
      <ScrollBar />
    </ScrollArea>
  );
};

export default ModelDetailsPanel;
