import { translationAtom } from "@/atoms/translations-atom";
import { creativityAtom } from "@/atoms/user-settings-atom";
import { Field, FieldDescription } from "@/components/ui/field";
import { FilledSlider } from "@/components/ui/filled-slider";
import { useAtom, useAtomValue } from "jotai";

export default function InputCreativity() {
  const t = useAtomValue(translationAtom);
  const [creativity, setCreativity] = useAtom(creativityAtom);

  return (
    <Field className="gap-2 rounded-2xl border border-foreground/6 bg-foreground/1 p-3 text-sm">
      <div className="relative">
        <FilledSlider
          aria-label={t("Creativity")}
          min={0}
          max={8}
          value={[creativity]}
          onValueChange={([value]) => setCreativity(value)}
        />
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3 font-medium text-white mix-blend-difference">
          <span className="opacity-70">{t("Creativity")}</span>
          <span className="tabular-nums">{creativity}</span>
        </div>
      </div>
      <FieldDescription>
        {t("Higher adds more new detail. Lower stays closer to your image.")}
      </FieldDescription>
    </Field>
  );
}
