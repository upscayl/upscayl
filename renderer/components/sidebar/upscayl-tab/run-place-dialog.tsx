import { CloudIcon, MonitorIcon } from "lucide-react";
import useTranslation from "@/components/hooks/use-translation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RunPlaceDialogProps } from "@/types/model-selection";

const RunPlaceDialog = ({
  open,
  modelName,
  onPick,
  onOpenChange,
}: RunPlaceDialogProps) => {
  const t = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogTitle>{modelName}</DialogTitle>
        <DialogDescription>
          {t("Where do you want to run this model?")}
        </DialogDescription>
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="outline"
            className="h-auto flex-col gap-2 rounded-2xl py-4 whitespace-normal"
            onClick={() => onPick("local")}
          >
            <MonitorIcon className="size-6" />
            <span className="font-semibold">{t("This computer")}</span>
            <span className="text-xs text-muted-foreground">
              {t("Runs on your device")}
            </span>
          </Button>
          <Button
            variant="outline"
            className="h-auto flex-col gap-2 rounded-2xl py-4 whitespace-normal"
            onClick={() => onPick("cloud")}
          >
            <CloudIcon className="size-6" />
            <span className="font-semibold">{t("Cloud")}</span>
            <span className="text-xs text-muted-foreground">{t("Faster")}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default RunPlaceDialog;
