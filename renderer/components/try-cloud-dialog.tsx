import { useAtomValue, useSetAtom } from "jotai";
import { CloudIcon } from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import { translationAtom } from "@/atoms/translations-atom";
import {
  desktopUserAtom,
  selectedModelIdAtom,
} from "@/atoms/user-settings-atom";
import { CLOUD_CHOICES } from "@common/models-list";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

interface TryCloudDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const TryCloudDialog = ({ open, onOpenChange }: TryCloudDialogProps) => {
  const t = useAtomValue(translationAtom);
  const user = useAtomValue(desktopUserAtom);
  const setModel = useSetAtom(selectedModelIdAtom);

  const tryCloud = () => {
    onOpenChange(false);
    if (user) return setModel(CLOUD_CHOICES[0].id);
    window.electron.invoke(ELECTRON_COMMANDS.OPEN_CLOUD_PAGE, "/pricing");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogTitle>{t("Try Upscayl Cloud")}</DialogTitle>
        <DialogDescription>
          {t(
            "Upscaling failed on this computer. Upscayl Cloud runs it on our servers, so you don't need a powerful graphics card.",
          )}
        </DialogDescription>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Not now")}
          </Button>
          <Button onClick={tryCloud}>
            <CloudIcon />
            {t("Try Upscayl Cloud")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TryCloudDialog;
