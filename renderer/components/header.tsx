import { FEATURE_FLAGS } from "@common/feature-flags";
import { useAtomValue } from "jotai";
import { translationAtom } from "@/atoms/translations-atom";
import { reduceAnimationsAtom } from "@/atoms/user-settings-atom";
import { Badge } from "./ui/badge";
import { cn } from "@/lib/utils";

export default function Header({
  version,
  className,
}: {
  version: string;
  className?: string;
}) {
  const t = useAtomValue(translationAtom);
  const reduceAnimations = useAtomValue(reduceAnimationsAtom);

  return (
    <div
      className={cn(
        "flex items-center px-4 pt-4 pb-1 [&_a]:[-webkit-app-region:no-drag]",
        className,
      )}
    >
      <a
        href="https://github.com/upscayl/upscayl"
        target="_blank"
        className={`group outline-none focus-visible:ring-2`}
      >
        <div className="flex items-center gap-2">
          <span className="relative inline-flex size-8">
            <span
              aria-hidden
              className={cn(
                "logo-haloabsolute -inset-[3px] hidden rounded-[13px] group-hover:block group-focus-visible:block",
                reduceAnimations && "lens-glow-still",
              )}
            />
            <img
              src="./icon.png"
              className="absolute -inset-1 size-10 max-w-none"
            />
            {/* <span
              aria-hidden
              className={cn(
                "lens-glow lens-glow-thin absolute -inset-px hidden rounded-[10px] group-hover:block group-focus-visible:block before:hidden",
                reduceAnimations && "lens-glow-still",
              )}
            /> */}
          </span>
          <div className="group flex items-center justify-start gap-1">
            <h1 className="text-lg font-medium text-foreground/80">
              {t`Upscayl`}
            </h1>
            <Badge
              variant="outline"
              className="-translate-x-5 opacity-0 duration-300 group-hover:translate-x-0 group-hover:opacity-100"
            >
              v{version} {FEATURE_FLAGS.APP_STORE_BUILD && "Mac"}
            </Badge>
          </div>
        </div>
      </a>
    </div>
  );
}
