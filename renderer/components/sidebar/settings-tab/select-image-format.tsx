import { translationAtom } from "@/atoms/translations-atom";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAtomValue } from "jotai";

export const IMAGE_OPTION_TABS =
  "grid w-full grid-cols-3 rounded-2xl bg-foreground/5 [&_[data-state=active]]:bg-background [&_[data-state=active]]:text-foreground [&_[data-state=active]]:shadow-sm";

type ImageFormatSelectProps = {
  saveImageAs: string;
  setExportType: (arg: string) => void;
  hideLabel?: boolean;
};

export function SelectImageFormat({
  saveImageAs,
  setExportType,
  hideLabel,
}: ImageFormatSelectProps) {
  const t = useAtomValue(translationAtom);

  const tabs = (
    <Tabs value={saveImageAs} onValueChange={setExportType}>
      <TabsList aria-label={t("SAVE IMAGE AS")} className={IMAGE_OPTION_TABS}>
        <TabsTrigger value="png">{t("PNG")}</TabsTrigger>
        <TabsTrigger value="jpg">{t("JPG")}</TabsTrigger>
        <TabsTrigger value="webp">{t("WEBP")}</TabsTrigger>
      </TabsList>
    </Tabs>
  );

  if (hideLabel) return tabs;

  return (
    <div className="inline-flex w-full items-center justify-between gap-2">
      <label className="text-sm font-medium">
        {t("SAVE IMAGE AS").toLowerCase()}
      </label>
      {tabs}
    </div>
  );
}
