import type { ComponentProps } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MoreHorizontalIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Pagination({ className, ...props }: ComponentProps<"nav">) {
  return (
    <nav
      data-slot="pagination"
      className={cn("mx-auto flex w-full justify-center", className)}
      {...props}
    />
  );
}

export function PaginationContent({
  className,
  ...props
}: ComponentProps<"ul">) {
  return (
    <ul
      data-slot="pagination-content"
      className={cn("flex items-center gap-1", className)}
      {...props}
    />
  );
}

export function PaginationItem(props: ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

export function PaginationLink({
  isActive,
  ...props
}: ComponentProps<typeof Button> & { isActive?: boolean }) {
  return (
    <Button
      type="button"
      data-slot="pagination-link"
      aria-current={isActive ? "page" : undefined}
      variant={isActive ? "outline" : "ghost"}
      size="icon-sm"
      {...props}
    />
  );
}

type DirectionProps = ComponentProps<typeof PaginationLink> & { text: string };

export function PaginationPrevious({ text, ...props }: DirectionProps) {
  return (
    <PaginationLink aria-label={text} size="sm" {...props}>
      <ChevronLeftIcon className="rtl:rotate-180" />
      <span className="hidden @lg:block">{text}</span>
    </PaginationLink>
  );
}

export function PaginationNext({ text, ...props }: DirectionProps) {
  return (
    <PaginationLink aria-label={text} size="sm" {...props}>
      <span className="hidden @lg:block">{text}</span>
      <ChevronRightIcon className="rtl:rotate-180" />
    </PaginationLink>
  );
}

export function PaginationEllipsis() {
  return (
    <span
      aria-hidden
      data-slot="pagination-ellipsis"
      className="flex size-8 items-center justify-center text-muted-foreground"
    >
      <MoreHorizontalIcon className="size-4" />
    </span>
  );
}
