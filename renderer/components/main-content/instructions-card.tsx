import { translationAtom } from "@/atoms/translations-atom";
import { useAtomValue } from "jotai";
import { SolarGalleryBoldDuotone } from "../icons/solar-gallery-bold-duetone";
import SolarLibraryIcon from "../icons/solar-library-icon";

function InstructionsCard({ batchMode }: { batchMode: boolean }) {
  const t = useAtomValue(translationAtom);

  return (
    <div className="flex h-full flex-col items-center justify-center rounded-4xl border border-dashed border-foreground/15 bg-secondary p-6 text-center shadow-inner glass-panel">
      {batchMode ? (
        <SolarLibraryIcon className="mb-2 size-14 text-muted-foreground/70" />
      ) : (
        <SolarGalleryBoldDuotone className="mb-2 size-14 text-muted-foreground" />
      )}
      <p className="text-xl font-semibold">
        {batchMode ? t("Select a Folder") : t("No image loaded")}
      </p>
      {batchMode ? (
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          {t(
            "Make sure that the folder doesn't contain anything except PNG, JPG, JPEG & WEBP images.",
          )}
        </p>
      ) : (
        <div className="mt-2 flex max-w-sm flex-col gap-2 text-sm text-muted-foreground">
          <p>
            {t("Upload or drag & drop an image to get started")}
            <br />
            {t("Supports: PNG, JPG, JPEG, WEBP")}
          </p>
        </div>
      )}
    </div>
  );
}

export default InstructionsCard;
