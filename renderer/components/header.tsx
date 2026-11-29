import { FEATURE_FLAGS } from "@common/feature-flags";
import { useAtomValue } from "jotai";
import { translationAtom } from "@/atoms/translations-atom";
import { Badge } from "./ui/badge";
import { cn } from "@/lib/utils";

export default function Header({
  version,
  children,
  className,
}: {
  version: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const t = useAtomValue(translationAtom);

  return (
    <div
      className={cn(
        "flex items-center justify-between border-b px-3 pb-2",
        className,
      )}
    >
      <a
        href="https://github.com/upscayl/upscayl"
        target="_blank"
        className={`outline-none focus-visible:ring-2`}
      >
        <div className="flex items-center gap-2">
          <img src="./logo.svg" className="size-8" />
          <div className="flex items-center justify-start gap-1">
            <h1 className="text-lg font-medium text-foreground/80">
              {t`Upscayl`}
            </h1>
            <Badge variant="outline">
              {version} {FEATURE_FLAGS.APP_STORE_BUILD && "Mac"}
            </Badge>
          </div>
        </div>
      </a>
      {children}
    </div>
  );
}
