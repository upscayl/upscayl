import { useEffect, useState } from "react";
import { DownloadIcon } from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import type { DownloadModel } from "@common/types/types";
import useTranslation from "@/components/hooks/use-translation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

const DOWNLOADS = {
  "imagine-plus": {
    title: "Download Upscayl Imagine Plus",
    message: "Upscayl Imagine Plus needs about 4.5 GB of downloads.",
    detail:
      "It downloads once and runs slowly (minutes per image). You need about 6 GB of free disk space and 16 GB of memory is recommended.",
  },
};

const DownloadDialog = ({ onCancel }: { onCancel: () => void }) => {
  const t = useTranslation();
  const [model, setModel] = useState<DownloadModel>("imagine-plus");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const ask = (_: unknown, asked: DownloadModel) => {
      setModel(asked);
      setOpen(true);
    };
    window.electron.on(ELECTRON_COMMANDS.CONFIRM_DOWNLOAD, ask);
    return () => {
      window.electron.off(ELECTRON_COMMANDS.CONFIRM_DOWNLOAD, ask);
    };
  }, []);

  const answer = (confirmed: boolean) => {
    setOpen(false);
    window.electron.send(ELECTRON_COMMANDS.ANSWER_DOWNLOAD, confirmed);
    if (!confirmed) onCancel();
  };

  const { title, message, detail } = DOWNLOADS[model];

  return (
    <Dialog open={open} onOpenChange={() => answer(false)}>
      <DialogContent className="sm:max-w-sm">
        <DialogTitle>{t(title)}</DialogTitle>
        <DialogDescription>
          {t(message)} {t(detail)}
        </DialogDescription>
        <DialogFooter className="mt-0 -mb-4">
          <Button variant="outline" onClick={() => answer(false)}>
            {t("Cancel")}
          </Button>
          <Button onClick={() => answer(true)}>
            <DownloadIcon />
            {t("Download")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DownloadDialog;
