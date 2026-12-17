import React from "react";
import { InfoIcon, useIconHover } from "../animated-icons";
import { Button } from "../ui/button";
import CountUp from "../ui/count-up";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "../ui/drawer";
import ToolbarHint from "./toolbar-hint";

// Shared by the Upscayl tab's "Your activity" drawer and the Remove
// Background tab's "Image info" drawer, so both toolbars open the same UI.

export const StatNumber = ({ value }: { value: number }) => (
  <CountUp
    from={0}
    to={value}
    separator=","
    direction="up"
    duration={1}
    className="count-up-text"
    delay={0}
  />
);

type InfoItem = { label: string; value: React.ReactNode };

// Title, a big headline value, a row of three counts and a list of details.
export const InfoOverview = ({
  title,
  empty,
  hero,
  counts,
  details,
}: {
  title: string;
  // Shown instead of the stats when there is nothing to show yet.
  empty?: { title: string; description: string } | null;
  hero: InfoItem;
  counts: InfoItem[];
  details: (InfoItem & { title?: string })[];
}) => (
  <>
    <DrawerHeader>
      <DrawerTitle className="px-2 pt-2 text-start text-sm font-medium text-muted-foreground">
        {title}
      </DrawerTitle>
    </DrawerHeader>
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-5">
      {empty ? (
        <div className="py-8 text-center">
          <p className="text-base font-semibold">{empty.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {empty.description}
          </p>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-border">
          <div className="pb-4">
            <p className="text-5xl font-semibold tracking-tight">
              {hero.value}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{hero.label}</p>
          </div>

          <div className="grid grid-cols-3 gap-3 py-4">
            {counts.map(({ label, value }) => (
              <div key={label}>
                <p className="text-xl font-semibold tracking-tight">{value}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>

          <dl className="flex flex-col gap-2 pt-4 text-xs">
            {details.map(({ label, value, title: hint }) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 truncate font-medium" title={hint}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  </>
);

// The toolbar's info button and the bottom drawer it opens.
export const ToolbarInfoDrawer = ({
  label,
  disabled,
  className,
  children,
}: {
  label: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) => {
  const infoHover = useIconHover();
  return (
    <Drawer>
      <ToolbarHint label={label}>
        <DrawerTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className={className}
            aria-label={label}
            disabled={disabled}
            {...infoHover.hoverProps}
          >
            <InfoIcon ref={infoHover.ref} className="size-4" />
          </Button>
        </DrawerTrigger>
      </ToolbarHint>
      <DrawerContent className="mx-auto w-full max-w-md rounded-4xl p-1">
        {children}
      </DrawerContent>
    </Drawer>
  );
};
