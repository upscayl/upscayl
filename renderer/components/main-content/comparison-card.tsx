import { cn } from "@/lib/utils";

interface ComparisonCardProps {
  label: string;
  dimensions?: string;
  scale?: string;
  position: "left" | "right";
}

function ComparisonCard({
  label,
  dimensions,
  scale,
  position,
}: ComparisonCardProps) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute top-3 z-10",
        "flex items-center gap-4 rounded-2xl",
        "border border-border/50 bg-card/50 text-card-foreground",
        "px-3 py-1.5",
        "backdrop-blur-2xl backdrop-saturate-150",
        "inset-shadow-sm inset-shadow-foreground/10",
        position === "left" ? "left-3" : "right-3",
        scale && "pr-1.5",
        !dimensions && "rounded-xl px-3.5 py-2",
      )}
    >
      <div className="flex flex-col gap-0">
        <p className="text-sm font-semibold tracking-tight">{label}</p>

        {dimensions && (
          <p className="text-xs font-medium text-muted-foreground tabular-nums">
            {dimensions}
          </p>
        )}
      </div>

      {scale && (
        <div
          className={cn(
            "flex size-10 shrink-0 items-center justify-center",
            "rounded-xl border border-border/50",
            "bg-foreground/5 text-card-foreground",
            "inset-shadow-xs inset-shadow-foreground/10",
            "text-sm font-semibold tabular-nums",
          )}
        >
          {scale}×
        </div>
      )}
    </div>
  );
}

export default ComparisonCard;
