import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ModelSelectionPanelProps } from "@/types/model-selection";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { motion } from "motion/react";

const ModelSelectionPanel = ({
  selectedModelId,
  visibleModels,
  onModelSelect,
}: ModelSelectionPanelProps) => {
  return (
    <ScrollArea
      className={cn(
        "h-full min-h-0 w-full",
        visibleModels.length > 5 && "pr-3",
      )}
    >
      <div className="flex flex-col gap-2 p-0.5">
        {visibleModels.map((model) => {
          const isSelected = model.id === selectedModelId;

          return (
            <motion.button
              type="button"
              id={model.id}
              key={model.id}
              onClick={() => onModelSelect(model.id)}
              aria-pressed={isSelected}
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              className={cn(
                "relative flex items-center gap-2 rounded-2xl p-1",
                "transition-[background-color,transform] duration-200 ease-out",
                "border border-transparent hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
                isSelected && "border border-border/40 bg-secondary",
              )}
            >
              {model.thumbnailSrc && (
                <img
                  src={model.thumbnailSrc}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="size-11 shrink-0 rounded-xl object-cover"
                />
              )}

              <div className="flex min-w-0 flex-col text-start">
                <p className="truncate text-xs">{model.name}</p>
                <p className="line-clamp-1 text-xs text-muted-foreground">
                  {model.description}
                </p>
              </div>

              <Badge
                variant="ghost"
                className="mr-1 ml-auto shrink-0 text-muted-foreground"
              >
                {model.kind}
              </Badge>
            </motion.button>
          );
        })}
      </div>
      <ScrollBar forceMount />
    </ScrollArea>
  );
};

export default ModelSelectionPanel;
