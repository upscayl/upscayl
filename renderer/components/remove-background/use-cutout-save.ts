import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import type { SaveRemoveBackgroundPayload } from "@common/types/types";
import useTranslation from "../hooks/use-translation";
import { ALPHA_BACKDROP } from "./compose-cutout";

type SaveState = "idle" | "saving" | "saved" | "error";

export function useCutoutSave({
  sourcePath,
  outputDir,
  fileName,
  fromHistory,
  look,
  renderResultData,
}: SaveRemoveBackgroundPayload & {
  fromHistory: boolean;
  look: string;
  renderResultData: () => Promise<Uint8Array | undefined>;
}) {
  const t = useTranslation();
  const request = useRef(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedPath, setSavedPath] = useState("");
  const [savedLook, setSavedLook] = useState("");
  const key = (style: string) => `${sourcePath}|${outputDir}|${style}`;

  const saveResult = async (original = false) => {
    if (!sourcePath || !outputDir) return;
    const id = ++request.current;
    setSaveState("saving");
    try {
      const data = original ? undefined : await renderResultData();
      if (id !== request.current) return;
      const saved = await window.electron.invoke(
        ELECTRON_COMMANDS.SAVE_REMOVE_BACKGROUND,
        { sourcePath, outputDir, fileName, data },
      );
      if (id !== request.current) return;
      setSavedPath(typeof saved === "string" ? saved : "");
      setSavedLook(key(original ? `${ALPHA_BACKDROP}|0|off` : look));
      setSaveState("saved");
    } catch (error) {
      if (id !== request.current) return;
      setSaveState("error");
      toast(t("Couldn't save the image"), {
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };

  useEffect(() => {
    setSaveState("idle");
    setSavedPath("");
    setSavedLook("");
    // Only a newly generated cutout triggers an automatic save.
    if (!fromHistory) void saveResult(true);
    return () => {
      request.current++;
    };
  }, [sourcePath, fromHistory]);

  return {
    saveState,
    savedPath,
    saveResult,
    hasUnsavedChanges: !!sourcePath && !!outputDir && savedLook !== key(look),
  };
}
