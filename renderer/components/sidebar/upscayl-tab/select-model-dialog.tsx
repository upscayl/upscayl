"use client";

import { useState } from "react";
import {
  BrainIcon,
  ChevronDownIcon,
  SearchIcon,
  useIconHover,
} from "@/components/animated-icons";
import { CLOUD_MODELS, MODELS } from "@common/models-list";
import { useAtomValue } from "jotai";
import { customModelIdsAtom } from "@/atoms/models-list-atom";
import useTranslation from "@/components/hooks/use-translation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getModelPreviewPaths } from "@/lib/model-selection";
import posthog from "posthog-js";
import ModelDetailsPanel from "./model-details-panel";
import ModelPreviewDialog from "./model-preview-dialog";
import ModelSelectionPanel from "./model-selection-panel";
import type {
  ModelFilter,
  ModelMode,
  ModelOption,
} from "@/types/model-selection";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

const MIN_DIALOG_SIZE = { width: 744, height: 432 };

const SelectModelDialog = ({
  mode,
  selectedModelId,
  onSelect,
}: {
  mode: ModelMode;
  selectedModelId: string;
  onSelect: (id: string) => void;
}) => {
  const t = useTranslation();
  const thumbnailHover = useIconHover();
  const chevronHover = useIconHover();
  const searchHover = useIconHover();
  const selectedHover = useIconHover();
  const cloud = mode === "cloud";

  const customModelIds = useAtomValue(customModelIdsAtom);
  const [open, setOpen] = useState(false);
  const [draftModelId, setDraftModelId] = useState(selectedModelId);
  const [zoomed, setZoomed] = useState(false);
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
    onSelect(modelId);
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

  const models = cloud ? CLOUD_MODELS : Object.values(MODELS);
  const draft = models.find(({ id }) => id === draftModelId);
  const current = models.find(({ id }) => id === selectedModelId);
  const thumbnailPath = getModelPreviewPaths(selectedModelId).thumbnail;

  const previewPaths = draft ? getModelPreviewPaths(draft.id) : null;
  const isBeforePreviewUnavailable =
    previewPaths !== null && brokenPreviewPaths.includes(previewPaths.before);
  const isAfterPreviewUnavailable =
    previewPaths !== null && brokenPreviewPaths.includes(previewPaths.after);
  const hasPreview =
    previewPaths !== null &&
    !isBeforePreviewUnavailable &&
    !isAfterPreviewUnavailable;

  const selectedModelName = draft ? t(draft.name) : draftModelId;
  const selectedModelDescription = draft
    ? t(draft.description)
    : "Imported custom model";

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const visibleModels: ModelOption[] = [
    ...models.map<ModelOption>(({ id, name, description }) => ({
      id,
      name: t(name),
      description: t(description),
      kind: cloud ? "cloud" : "built-in",
      thumbnailSrc: getModelPreviewPaths(id).thumbnail,
    })),
    ...(cloud ? [] : customModelIds).map((modelId) => ({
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
        variant="outline"
        className="h-auto min-w-0 justify-start gap-3 rounded-2xl border border-foreground/6 bg-foreground/4 bg-clip-border p-2 pr-3 text-left whitespace-normal text-secondary-foreground hover:border-foreground/10 hover:bg-foreground/5"
        size="lg"
        onClick={() => setModelDialogOpen(true)}
        onMouseEnter={() => {
          thumbnailHover.hoverProps.onMouseEnter();
          chevronHover.hoverProps.onMouseEnter();
        }}
        onMouseLeave={() => {
          thumbnailHover.hoverProps.onMouseLeave();
          chevronHover.hoverProps.onMouseLeave();
        }}
      >
        {brokenPreviewPaths.includes(thumbnailPath) ? (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-foreground/10">
            <BrainIcon
              ref={thumbnailHover.ref}
              className="size-6 text-muted-foreground"
            />
          </span>
        ) : (
          <img
            src={thumbnailPath}
            alt=""
            className="size-16 shrink-0 rounded-xl object-cover"
            onError={() => markPreviewUnavailable(thumbnailPath)}
          />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-semibold wrap-break-word text-foreground">
            {current ? t(current.name) : selectedModelId}
          </span>
          <span className="line-clamp-2 text-xs font-normal text-muted-foreground">
            {current ? t(current.description) : "Imported custom model"}
          </span>
        </span>
        <ChevronDownIcon
          ref={chevronHover.ref}
          className="size-4 shrink-0 text-muted-foreground"
        />
      </Button>

      <Dialog open={open} onOpenChange={setModelDialogOpen}>
        <DialogContent
          showCloseButton={false}
          className="flex max-h-[calc(100vh-2rem)] min-w-186 flex-col gap-2 overflow-hidden px-0 pt-0"
          style={{ height: MIN_DIALOG_SIZE.height }}
          resize={{ id: "model", minSize: MIN_DIALOG_SIZE }}
        >
          <div
            className="flex items-center gap-2 border-b p-0 px-3 pr-1.5"
            {...searchHover.hoverProps}
          >
            <SearchIcon ref={searchHover.ref} className="size-4 shrink-0" />
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search models..."
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {!cloud && (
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
            )}
          </div>
          {visibleModels.length > 0 ? (
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,45fr)_1px_minmax(0,55fr)] grid-rows-[minmax(0,1fr)] gap-2 pr-0.5 pl-3">
              <ModelSelectionPanel
                selectedModelId={draftModelId}
                visibleModels={visibleModels}
                onModelSelect={setDraftModelId}
              />
              <Separator orientation="vertical" className="h-full" />
              <ModelDetailsPanel
                mode={mode}
                modelName={selectedModelName}
                modelDescription={selectedModelDescription}
                previewPaths={previewPaths}
                hasPreview={hasPreview}
                isBeforePreviewUnavailable={isBeforePreviewUnavailable}
                isAfterPreviewUnavailable={isAfterPreviewUnavailable}
                onPreviewUnavailable={markPreviewUnavailable}
                onZoom={() => setZoomed(true)}
              />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center text-muted-foreground">
              No models match your search.
            </div>
          )}

          <DialogFooter className="mt-0 inline-flex w-full items-center justify-between p-2 pt-0 pb-3 pl-4 text-sm [&>div]:inline-flex [&>div]:gap-2">
            <div
              className="mr-auto inline-flex items-center gap-1! font-medium"
              {...selectedHover.hoverProps}
            >
              <BrainIcon ref={selectedHover.ref} className="size-4" />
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

      {zoomed && (
        <ModelPreviewDialog
          modelName={selectedModelName}
          previewPaths={previewPaths}
          isBeforePreviewUnavailable={isBeforePreviewUnavailable}
          isAfterPreviewUnavailable={isAfterPreviewUnavailable}
          onPreviewUnavailable={markPreviewUnavailable}
          onClose={() => setZoomed(false)}
        />
      )}
    </div>
  );
};

export default SelectModelDialog;
