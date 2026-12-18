import { useIconHover, type AnimatedIcon } from "@/components/animated-icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { type VariantProps } from "class-variance-authority";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export default function NavItem({
  label,
  icon: Icon,
  active,
  onClick,
  className,
  variant,
}: {
  label: string;
  icon: AnimatedIcon;
  active?: boolean;
  onClick: () => void;
  className?: string;
  variant?: VariantProps<typeof buttonVariants>["variant"];
}) {
  const iconHover = useIconHover();

  return (
    <Tooltip delayDuration={400}>
      <TooltipTrigger asChild>
        <Button
          variant={variant ?? "ghost"}
          aria-label={label}
          aria-current={active ? "page" : undefined}
          size="icon-lg"
          className={cn(
            "rounded-full border-none",
            !variant && [
              "text-muted-foreground transition-colors",
              "hover:bg-primary/10! hover:text-foreground",
              active &&
                "bg-primary/20 text-primary hover:bg-primary/15 hover:text-primary",
            ],
            className,
          )}
          onClick={onClick}
          {...iconHover.hoverProps}
        >
          <Icon ref={iconHover.ref} className="size-4.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
