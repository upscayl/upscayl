import React, { useEffect } from "react";
import { useAtomValue } from "jotai";
import { translationAtom } from "@/atoms/translations-atom";
import { cloudModeAtom } from "@/atoms/user-settings-atom";
import HolographicLoader from "./holographic-loader";

function ProgressBar({
  progress,
  doubleUpscaylCounter,
  batchMode,
}: {
  progress: string;
  doubleUpscaylCounter: number;
  batchMode: boolean;
}) {
  const [batchProgress, setBatchProgress] = React.useState(0);
  const [percent, setPercent] = React.useState(0);
  const t = useAtomValue(translationAtom);
  const cloudMode = useAtomValue(cloudModeAtom);

  useEffect(() => {
    const progressString = progress.trim().replace(/\n/g, "");
    // Remove trailing and leading spaces
    if (progressString.includes("Successful")) {
      setBatchProgress((prev) => prev + 1);
    }
    const value = parseFloat(progressString);
    if (progressString.includes("%") && !Number.isNaN(value)) {
      setPercent(Math.floor(value));
    }
  }, [progress]);

  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center">
      <HolographicLoader className="absolute inset-0" />
      <div
        role="status"
        className="relative flex flex-col items-center gap-2 px-6 text-center text-white"
      >
        {!cloudMode && (
          <p className="font-['Bebas_Neue'] text-[11rem] leading-none text-white/80 tabular-nums mix-blend-plus-lighter">
            {percent}%
          </p>
        )}
        {cloudMode && <p className="text-2xl font-bold">{progress}</p>}
        {batchMode && (
          <p className="text-sm font-bold">
            {t("Batch Upscayl In Progress:")} {batchProgress}
          </p>
        )}
        {!batchMode && doubleUpscaylCounter > 0 && (
          <p className="text-sm font-bold">
            {t("Pass {pass}", { pass: doubleUpscaylCounter })}
          </p>
        )}
      </div>
    </div>
  );
}

export default ProgressBar;
