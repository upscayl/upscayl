import useTranslation from "@/components/hooks/use-translation";
import { Button } from "@/components/ui/button";
import { EXAMPLES } from "@/lib/model-selection";
import type { ExampleButtonsProps } from "@/types/model-selection";

const ExampleButtons = ({ example, onExampleChange }: ExampleButtonsProps) => {
  const t = useTranslation();

  return (
    <div className="flex justify-center gap-1.5">
      {EXAMPLES.map((number) => (
        <Button
          key={number}
          size="icon-sm"
          variant={number === example ? "default" : "outline"}
          aria-label={`${t("Example")} ${number}`}
          aria-pressed={number === example}
          onClick={() => onExampleChange(number)}
        >
          {number}
        </Button>
      ))}
    </div>
  );
};

export default ExampleButtons;
