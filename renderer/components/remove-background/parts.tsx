import { cn } from "@/lib/utils";
import type { AnimatedIcon, AnimatedIconHandle } from "../animated-icons";
import useTranslation from "../hooks/use-translation";
import { ALPHA_BACKDROP } from "./compose-cutout";
import type { RemoveBackgroundStatus } from "./index";

export const PanelCard = ({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) => (
  <div
    {...props}
    className={cn(
      "rounded-2xl border border-foreground/10 bg-foreground/7 p-3 shadow-sm [@media(max-height:879px)]:p-2",
      className,
    )}
  >
    {children}
  </div>
);

export const CardHeading = ({
  title,
  value,
  icon: Icon,
  iconRef,
  className,
}: {
  className?: string;
  title: string;
  value?: string;
  icon?: AnimatedIcon;
  iconRef?: React.Ref<AnimatedIconHandle>;
}) => (
  <div className={cn("flex items-center justify-between gap-2", className)}>
    <p className="flex min-w-0 items-center gap-2 px-px text-sm font-medium">
      {Icon && (
        <Icon
          ref={iconRef}
          className="size-4 shrink-0 text-muted-foreground"
        />
      )}
      <span className="truncate">{title}</span>
    </p>
    {value && (
      <span className="shrink-0 font-mono text-xs text-muted-foreground uppercase">
        {value}
      </span>
    )}
  </div>
);

export const BackdropSwatch = ({
  value,
  selected,
  onSelect,
  label,
  showLabel = false,
  disabled = false,
  className,
}: {
  value: string;
  selected: boolean;
  onSelect: (value: string) => void;
  label?: string;
  showLabel?: boolean;
  disabled?: boolean;
  className?: string;
}) => (
  <button
    type="button"
    aria-label={label ?? value}
    aria-pressed={selected}
    disabled={disabled}
    onClick={() => onSelect(value)}
    style={value === ALPHA_BACKDROP ? undefined : { backgroundColor: value }}
    className={cn(
      "flex items-center justify-center border border-foreground/10 transition-shadow disabled:pointer-events-none disabled:opacity-80",
      value === ALPHA_BACKDROP && "transparency-grid",
      className,
    )}
  >
    {showLabel && label ? (
      <span className="rounded-sm bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-foreground/80">
        {label.toUpperCase()}
      </span>
    ) : null}
  </button>
);

export const middleTruncate = (value: string, max = 24) => {
  if (value.length <= max) return value;
  const keep = max - 1;
  const head = Math.ceil(keep / 2);
  const tail = Math.floor(keep / 2);
  return `${value.slice(0, head)}…${value.slice(value.length - tail)}`;
};

export const StatusPill = ({ status }: { status: RemoveBackgroundStatus }) => {
  const t = useTranslation();
  if (status === "empty") return null;
  const meta = {
    ready: { label: t("Ready"), dot: "bg-muted-foreground/60" },
    processing: { label: t("Processing…"), dot: "bg-amber-500 animate-pulse" },
    complete: { label: t("Background Removed"), dot: "bg-emerald-500" },
    error: { label: t("Error"), dot: "bg-destructive" },
  }[status];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-foreground/10 bg-foreground/[0.03] px-2.5 py-0.5 text-xs text-muted-foreground">
      <span
        aria-hidden="true"
        className={cn("size-1.5 rounded-full", meta.dot)}
      />
      {meta.label}
    </span>
  );
};
