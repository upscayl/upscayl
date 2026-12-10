import { MODELS } from "@common/models-list";
import useTranslation from "@/components/hooks/use-translation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ModelPreviewDialogProps } from "@/types/model-selection";
import ModelImageComparison from "./model-image-comparison";

const ModelPreviewDialog = ({
  modelId,
  previewPaths,
  isBeforePreviewUnavailable,
  isAfterPreviewUnavailable,
  onPreviewUnavailable,
  onClose,
}: ModelPreviewDialogProps) => {
  const t = useTranslation();

  if (!modelId || !previewPaths) return null;

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        resize={{ id: "model-preview", minSize: { width: 560, height: 440 } }}
        className="flex w-full flex-col overflow-hidden border-border/80 bg-popover p-0 sm:max-h-[90vh] sm:max-w-[90vw]"
      >
        <DialogHeader className="gap-0 p-3">
          <DialogTitle className="font-semibold tracking-tight">
            {t(MODELS[modelId].name)}
          </DialogTitle>
          <DialogDescription>
            Compare the bundled before and after preview
          </DialogDescription>
        </DialogHeader>
        <div className="m-1.5 mt-2.5 min-h-0 overflow-hidden rounded-3xl bg-black p-0 group-data-resized/dialog:flex-1">
          <ModelImageComparison
            beforeSrc={previewPaths.before}
            afterSrc={previewPaths.after}
            beforeAlt="Zoomed in Image - Before"
            afterAlt="Zoomed in Image - After"
            beforeLabel={t("Before")}
            afterLabel={t("After")}
            isBeforeUnavailable={isBeforePreviewUnavailable}
            isAfterUnavailable={isAfterPreviewUnavailable}
            className="aspect-video max-h-[calc(90vh-6rem)] min-h-[20rem] w-full group-data-resized/dialog:aspect-auto group-data-resized/dialog:h-full group-data-resized/dialog:max-h-none"
            onPreviewUnavailable={onPreviewUnavailable}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ModelPreviewDialog;
