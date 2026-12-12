"use client";

import { useState } from "react";
import { BrainIcon, ChevronDownIcon, SearchIcon } from "lucide-react";
import { MODELS } from "@common/models-list";
import type { ModelId } from "@common/models-list";
import { useAtom, useAtomValue } from "jotai";
import { selectedModelIdAtom } from "@/atoms/user-settings-atom";
import { customModelIdsAtom } from "@/atoms/models-list-atom";
import useTranslation from "@/components/hooks/use-translation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getModelPreviewPaths, isBuiltInModelId } from "@/lib/model-selection";
import posthog from "posthog-js";
import ModelDetailsPanel from "./model-details-panel";
import ModelPreviewDialog from "./model-preview-dialog";
import ModelSelectionPanel from "./model-selection-panel";
import type { ModelFilter, ModelOption } from "@/types/model-selection";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

const MIN_DIALOG_SIZE = { width: 744, height: 432 };

const SelectModelDialog = () => {
  const t = useTranslation();
  const [selectedModelId, setSelectedModelId] = useAtom(selectedModelIdAtom);
  const customModelIds = useAtomValue(customModelIdsAtom);
  const [open, setOpen] = useState(false);
  const [draftModelId, setDraftModelId] = useState(selectedModelId);
  const [zoomedModelId, setZoomedModelId] = useState<ModelId | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [modelFilter, setModelFilter] = useState<ModelFilter>("all");
  const [brokenPreviewPaths, setBrokenPreviewPaths] = useState<string[]>([]);

  const setModelDialogOpen = (isOpen: boolean) => {
    if (isOpen) {
      setDraftModelId(selectedModelId);
      setSearchQuery("");
      setModelFilter("all");
    }

    setOpen(isOpen);
  };

  const selectModel = (modelId: string) => {
    setSelectedModelId(modelId);
    setOpen(false);

    posthog.capture("model_selected", {
      $ip: "0.0.0.0",
      $geoip_disable: true,
      model: modelId,
    });
  };

  const markPreviewUnavailable = (path: string) => {
    setBrokenPreviewPaths((paths) =>
      paths.includes(path) ? paths : [...paths, path],
    );
  };

  const selectedBuiltInModelId = isBuiltInModelId(draftModelId)
    ? draftModelId
    : null;
  const currentBuiltInModelId = isBuiltInModelId(selectedModelId)
    ? selectedModelId
    : null;
  const previewPaths = selectedBuiltInModelId
    ? getModelPreviewPaths(selectedBuiltInModelId)
    : null;
  const isBeforePreviewUnavailable =
    previewPaths !== null && brokenPreviewPaths.includes(previewPaths.before);
  const isAfterPreviewUnavailable =
    previewPaths !== null && brokenPreviewPaths.includes(previewPaths.after);
  const hasPreview =
    previewPaths !== null &&
    !isBeforePreviewUnavailable &&
    !isAfterPreviewUnavailable;
  const selectedModelName = selectedBuiltInModelId
    ? t(MODELS[selectedBuiltInModelId].name)
    : draftModelId;
  const selectedModelDescription = selectedBuiltInModelId
    ? t(MODELS[selectedBuiltInModelId].description)
    : "Imported custom model";
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const visibleModels: ModelOption[] = [
    ...(Object.keys(MODELS) as ModelId[]).map((modelId) => ({
      id: modelId,
      name: t(MODELS[modelId].name),
      description: t(MODELS[modelId].description),
      kind: "built-in" as const,
      afterPreviewSrc: getModelPreviewPaths(modelId).after,
    })),
    ...customModelIds.map((modelId) => ({
      id: modelId,
      name: modelId,
      description: "Imported custom model",
      kind: "custom" as const,
    })),
  ].filter((model) => {
    const matchesFilter = modelFilter === "all" || model.kind === modelFilter;
    const matchesSearch =
      !normalizedSearchQuery ||
      model.name.toLowerCase().includes(normalizedSearchQuery) ||
      model.description.toLowerCase().includes(normalizedSearchQuery);

    return matchesFilter && matchesSearch;
  });

  return (
    <div className="flex flex-col gap-4">
      <Button
        variant="secondary"
        className="h-auto min-h-12 min-w-0 justify-start gap-2 rounded-2xl border border-foreground/10 bg-white px-3 py-3 text-left whitespace-normal shadow-sm hover:bg-neutral-50 dark:border-foreground/15 dark:bg-foreground/8 dark:hover:bg-foreground/13"
        size="lg"
        onClick={() => setModelDialogOpen(true)}
      >
        <BrainIcon className="mt-0.5 size-4 shrink-0 self-start text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 whitespace-normal">
          <span className="font-semibold wrap-break-word text-foreground">
            {currentBuiltInModelId
              ? t(MODELS[currentBuiltInModelId].name)
              : selectedModelId}
          </span>
          {currentBuiltInModelId && (
            <span className="text-xs leading-snug font-normal wrap-break-word text-muted-foreground">
              {t(MODELS[currentBuiltInModelId].description)}
            </span>
          )}
        </span>
        <ChevronDownIcon className="ml-auto size-4 text-muted-foreground" />
      </Button>

      <Dialog open={open} onOpenChange={setModelDialogOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[calc(100vh-2rem)] min-w-186 flex-col gap-2 overflow-hidden px-0 pt-0"
          style={{ height: MIN_DIALOG_SIZE.height }}
          resize={{ id: "model", minSize: MIN_DIALOG_SIZE }}
        >
          <div className="flex items-center gap-2 border-b p-0 px-3 pr-1.5">
            <SearchIcon className="size-4 shrink-0" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search models..."
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <Select
              value={modelFilter}
              onValueChange={(value) => setModelFilter(value as ModelFilter)}
            >
              <Button variant="outline" size="sm" asChild>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
              </Button>
              <SelectContent>
                <SelectItem value="all">All models</SelectItem>
                <SelectItem value="built-in">Built-in models</SelectItem>
                <SelectItem value="custom">Custom models</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {visibleModels.length > 0 ? (
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,45fr)_1px_minmax(0,55fr)] grid-rows-[minmax(0,1fr)] gap-2 pr-0.5 pl-3">
              {/* Models list */}
              <ModelSelectionPanel
                selectedModelId={draftModelId}
                visibleModels={visibleModels}
                onModelSelect={setDraftModelId}
              />
              <Separator orientation="vertical" className="h-full" />
              <ModelDetailsPanel
                modelId={selectedBuiltInModelId}
                modelName={selectedModelName}
                modelDescription={selectedModelDescription}
                previewPaths={previewPaths}
                hasPreview={hasPreview}
                isBeforePreviewUnavailable={isBeforePreviewUnavailable}
                isAfterPreviewUnavailable={isAfterPreviewUnavailable}
                onPreviewUnavailable={markPreviewUnavailable}
                onZoom={setZoomedModelId}
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
              No models match your search.
            </div>
          )}

          <DialogFooter className="mt-0 inline-flex w-full items-center justify-between p-2 pt-0 pb-3 pl-4 text-sm [&>div]:inline-flex [&>div]:gap-2">
            <div className="mr-auto inline-flex items-center gap-1! font-medium">
              <BrainIcon className="size-4" />
              {selectedModelName}
            </div>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                {t("Cancel")}
              </Button>
            </DialogTrigger>
            <Button
              size="sm"
              className="min-w-32"
              onClick={() => selectModel(draftModelId)}
            >
              Use Model
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ModelPreviewDialog
        modelId={zoomedModelId}
        previewPaths={previewPaths}
        isBeforePreviewUnavailable={isBeforePreviewUnavailable}
        isAfterPreviewUnavailable={isAfterPreviewUnavailable}
        onPreviewUnavailable={markPreviewUnavailable}
        onClose={() => setZoomedModelId(null)}
      />
    </div>
  );
};

export default SelectModelDialog;
