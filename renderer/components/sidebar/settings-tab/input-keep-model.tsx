import { translationAtom } from "@/atoms/translations-atom";
import { keepModelMinutesAtom } from "@/atoms/user-settings-atom";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Slider } from "@/components/ui/slider";
import { useAtom, useAtomValue } from "jotai";

export default function InputKeepModel() {
  const t = useAtomValue(translationAtom);
  const [minutes, setMinutes] = useAtom(keepModelMinutesAtom);

  return (
    <Field className="gap-2 text-sm">
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor="keep-model-slider" className="normal-case!">
          {t("Keep Imagine loaded")}
        </FieldLabel>
        <span className="text-muted-foreground tabular-nums">
          {minutes === 0
            ? t("Instant unload")
            : t("{minutes} min", { minutes: minutes.toString() })}
        </span>
      </div>
      <Slider
        id="keep-model-slider"
        min={0}
        max={25}
        value={[minutes]}
        onValueChange={([value]) => setMinutes(value)}
      />
      <FieldDescription>
        {t(
          "Faster next run, but uses about 8 GB of memory. Changes apply after your next run.",
        )}
      </FieldDescription>
    </Field>
  );
}
