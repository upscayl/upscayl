import { translationAtom } from "@/atoms/translations-atom";
import { sidenavExpandedAtom } from "@/atoms/user-settings-atom";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { useAtom, useAtomValue } from "jotai";

const ExpandedModeToggle = () => {
  const [expanded, setExpanded] = useAtom(sidenavExpandedAtom);
  const t = useAtomValue(translationAtom);

  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor="expanded-mode-switch">
          {t`EXPANDED MODE`.toLowerCase()}
        </FieldLabel>
        <FieldDescription>
          {t`If enabled, the sidebar and history filters show labels next to their icons.`}
        </FieldDescription>
      </FieldContent>
      <Switch
        id="expanded-mode-switch"
        checked={expanded}
        onCheckedChange={setExpanded}
      />
    </Field>
  );
};

export default ExpandedModeToggle;
