import { CloudIcon, CheckIcon } from "lucide-react";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import useTranslation from "@/components/hooks/use-translation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CloudAdvertDialogProps } from "@/types/model-selection";

const PERKS = [
  "No powerful graphics card needed",
  "Extra AI models made for photos, textures and nature",
  "Face Refinement for clearer faces",
  "Detail Recovery for finer details",
  "Your computer stays free while it upscales",
];

const CloudAdvertDialog = ({
  open,
  loggedIn,
  onOpenChange,
}: CloudAdvertDialogProps) => {
  const t = useTranslation();

  const openPricing = () => {
    onOpenChange(false);
    window.electron.invoke(
      ELECTRON_COMMANDS.OPEN_CLOUD_PAGE,
      loggedIn ? "/pricing?tab=payg" : "/pricing",
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{t("Supercharge with Upscayl Cloud")}</DialogTitle>
        <DialogDescription>
          {loggedIn
            ? t("You're out of credits. Get more to use this model.")
            : t(
                "This model runs on our servers. Log in from the bottom left, or see the plans.",
              )}
        </DialogDescription>
        <ul className="flex flex-col gap-2 text-sm">
          {PERKS.map((perk) => (
            <li key={perk} className="flex items-center gap-2">
              <CheckIcon className="size-4 shrink-0 text-primary" />
              {t(perk)}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Not now")}
          </Button>
          <Button onClick={openPricing}>
            <CloudIcon />
            {loggedIn ? t("Get credits") : t("See plans")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CloudAdvertDialog;
