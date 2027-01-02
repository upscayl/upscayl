import useTranslation from "@/components/hooks/use-translation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CloudIcon } from "lucide-react";
import { EXAMPLES } from "@/lib/model-selection";
import type { ModelPreviewDialogProps } from "@/types/model-selection";
import ExampleButtons from "./example-buttons";
import ModelImageComparison from "./model-image-comparison";

const ModelPreviewDialog = ({
  modelName,
  previewPaths,
  isBeforePreviewUnavailable,
  isAfterPreviewUnavailable,
  onPreviewUnavailable,
  onClose,
  showExamples,
  example,
  onExampleChange,
  models,
  modelId,
  onModelChange,
}: ModelPreviewDialogProps) => {
  const t = useTranslation();

  if (!previewPaths) {
    return null;
  }

  // The comparison slider also listens for arrow keys, so the keys are caught here before they reach it.
  const stepModel = (step: 1 | -1) => {
    const index = models.findIndex(({ id }) => id === modelId);
    onModelChange(models[(index + step + models.length) % models.length].id);
  };

  const handleKeys = (event: React.KeyboardEvent) => {
    // The open dropdown is drawn outside this popup but still sends its key presses here, and it needs the arrows itself.
    if (!event.currentTarget.contains(event.target as Node)) return;

    const number = Number(event.key);

    if (event.key === "ArrowLeft" || event.key === "ArrowUp") stepModel(-1);
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      stepModel(1);
    } else if (showExamples && EXAMPLES.includes(number)) {
      onExampleChange(number);
    } else return;

    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        onKeyDownCapture={handleKeys}
        resize={{ id: "model-preview", minSize: { width: 560, height: 440 } }}
        className="flex w-full flex-col gap-0 overflow-hidden border-border/80 bg-popover p-0 sm:max-h-[90vh] sm:max-w-[90vw]"
      >
        <DialogHeader className="h-auto shrink-0 flex-row items-center gap-3 p-2">
          <DialogTitle className="sr-only">{modelName}</DialogTitle>
          <Select value={modelId} onValueChange={onModelChange}>
            <SelectTrigger size="sm" className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {models.map((model) => (
                <SelectItem key={model.id} value={model.id}>
                  {model.name}
                  {model.kind === "cloud" && <CloudIcon />}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogDescription className="text-xs">
            {t("← → change model")}
            {showExamples && ` · ${t("1–5 change photo")}`}
          </DialogDescription>
        </DialogHeader>
        <div className="relative m-1.5 mt-0 min-h-0 overflow-hidden rounded-3xl bg-black p-0 group-data-resized/dialog:flex-1">
          <ModelImageComparison
            beforeSrc={previewPaths.before}
            afterSrc={previewPaths.after}
            beforeAlt="Zoomed in Image - Before"
            afterAlt="Zoomed in Image - After"
            beforeLabel={t("Before")}
            afterLabel={t("After")}
            isBeforeUnavailable={isBeforePreviewUnavailable}
            isAfterUnavailable={isAfterPreviewUnavailable}
            className="aspect-video max-h-[calc(90vh-5rem)] min-h-[20rem] w-full group-data-resized/dialog:aspect-auto group-data-resized/dialog:h-full group-data-resized/dialog:max-h-none"
            onPreviewUnavailable={onPreviewUnavailable}
          />
          {showExamples && (
            <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full bg-background/80 p-1">
              <ExampleButtons
                example={example}
                onExampleChange={onExampleChange}
              />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ModelPreviewDialog;
