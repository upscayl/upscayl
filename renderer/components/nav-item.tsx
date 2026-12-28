import { useIconHover, type AnimatedIcon } from "@/components/animated-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { type VariantProps } from "class-variance-authority";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function NavLabel({
  show,
  children,
}: {
  show: boolean;
  children: React.ReactNode;
}) {
  return (
    <span
      aria-hidden={!show}
      className={cn(
        "overflow-hidden text-sm whitespace-nowrap transition-[max-width,opacity] duration-300 ease-out",
        show ? "max-w-40 opacity-100" : "max-w-0 opacity-0",
      )}
    >
      <span className="ml-3 block truncate">{children}</span>
    </span>
  );
}

export default function NavItem({
  label,
  text,
  icon: Icon,
  active,
  onClick,
  className,
  variant,
  expanded,
}: {
  label: string;
  text?: string;
  icon: AnimatedIcon;
  active?: boolean;
  onClick: () => void;
  className?: string;
  variant?: VariantProps<typeof buttonVariants>["variant"];
  expanded?: boolean;
}) {
  const iconHover = useIconHover();
  const animated = expanded !== undefined;

  return (
    <Tooltip delayDuration={400}>
      <TooltipTrigger asChild>
        <Button
          variant={variant ?? "ghost"}
          aria-label={label}
          aria-current={active ? "page" : undefined}
          size={animated ? "default" : "icon-lg"}
          className={cn(
            "rounded-full border-none",
            animated &&
              "relative isolate h-10 w-full justify-start gap-0 px-[11px]",
            !variant && [
              "text-muted-foreground transition-colors",
              active && animated
                ? "text-primary hover:bg-transparent! hover:text-primary"
                : "hover:bg-primary/10! hover:text-foreground",
              active &&
                !animated &&
                "bg-primary/20 text-primary hover:bg-primary/15 hover:text-primary",
            ],
            className,
          )}
          onClick={onClick}
          {...iconHover.hoverProps}
        >
          {animated && !variant && (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 -z-10 rounded-full bg-primary/20 transition-[opacity,scale] ease-out motion-reduce:transition-none",
                active
                  ? "scale-100 opacity-100 duration-200"
                  : "scale-90 opacity-0 duration-[120ms]",
              )}
            />
          )}
          <Icon ref={iconHover.ref} className="size-4.5 shrink-0" />
          {animated && <NavLabel show={!!expanded}>{text ?? label}</NavLabel>}
        </Button>
      </TooltipTrigger>
      {!expanded && <TooltipContent side="right">{label}</TooltipContent>}
    </Tooltip>
  );
}
