"use client";

import { useState } from "react";
import {
  BrainIcon,
  ChevronDownIcon,
  SearchIcon,
  useIconHover,
} from "@/components/animated-icons";
import { CLOUD_CHOICES, getModelId, MODELS } from "@common/models-list";
import { useAtom, useAtomValue } from "jotai";
import { customModelIdsAtom } from "@/atoms/models-list-atom";
import { modelFilterAtom } from "@/atoms/user-settings-atom";
import useTranslation from "@/components/hooks/use-translation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getModelPreviewPaths, hasExamples } from "@/lib/model-selection";
import posthog from "posthog-js";
import ModelDetailsPanel from "./model-details-panel";
import ModelPreviewDialog from "./model-preview-dialog";
import ModelSelectionPanel from "./model-selection-panel";
import RunPlaceDialog from "./run-place-dialog";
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

const SelectModelDialog = ({
  selectedModelId,
  onSelect,
}: {
  selectedModelId: string;
  onSelect: (id: string) => void;
}) => {
  const t = useTranslation();
  const thumbnailHover = useIconHover();
  const chevronHover = useIconHover();
  const searchHover = useIconHover();
  const selectedHover = useIconHover();

  const customModelIds = useAtomValue(customModelIdsAtom);
  const [open, setOpen] = useState(false);
  const [draftModelId, setDraftModelId] = useState(selectedModelId);
  const [zoomed, setZoomed] = useState(false);
  const [askPlace, setAskPlace] = useState(false);
  const [example, setExample] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [modelFilter, setModelFilter] = useAtom(modelFilterAtom);
  const [brokenPreviewPaths, setBrokenPreviewPaths] = useState<string[]>([]);

  const setModelDialogOpen = (isOpen: boolean) => {
    if (isOpen) {
      setDraftModelId(selectedModelId);
      setSearchQuery("");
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

  const models = [...Object.values(MODELS), ...CLOUD_CHOICES];
  // A model that runs in both places gets one row, so its "cloud:" twin is left out of the list.
  const rows = models.filter(({ id }) => getModelId(id) === id);
  const isCloud = (id: string) =>
    CLOUD_CHOICES.some((model) => model.id === id);
  const draft = models.find(({ id }) => id === draftModelId);
  const current = models.find(({ id }) => id === selectedModelId);
  const thumbnailPath = getModelPreviewPaths(selectedModelId).thumbnail;

  const previewPaths = draft ? getModelPreviewPaths(draft.id, example) : null;
  const showExamples = hasExamples(draftModelId);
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
  const allModels: ModelOption[] = [
    ...rows.map<ModelOption>(({ id, name, description }) => ({
      id,
      name: t(name),
      description: t(description),
      kind: isCloud(id) ? "cloud" : "built-in",
      thumbnailSrc: getModelPreviewPaths(id).thumbnail,
      cloudId: CLOUD_CHOICES.find((model) => model.id === `cloud:${id}`)?.id,
    })),
    ...customModelIds.map<ModelOption>((modelId) => ({
      id: modelId,
      name: modelId,
      description: "Imported custom model",
      kind: "custom",
    })),
  ];
  const filteredModels = allModels.filter((model) => {
    const matchesFilter =
      modelFilter === "all" ||
      (modelFilter === "local" && model.kind !== "cloud") ||
      (modelFilter === "cloud" && !!model.cloudId) ||
      model.kind === modelFilter;
    const matchesSearch =
      !normalizedSearchQuery ||
      model.name.toLowerCase().includes(normalizedSearchQuery) ||
      model.description.toLowerCase().includes(normalizedSearchQuery);

    return matchesFilter && matchesSearch;
  });
  // With the local or Cloud filter on, the place is already chosen, so a model that runs in both shows only that one icon.
  const visibleModels = filteredModels.map((model): ModelOption => {
    if (modelFilter === "all" || !model.cloudId) return model;

    return {
      ...model,
      cloudId: undefined,
      kind: modelFilter === "cloud" ? "cloud" : model.kind,
    };
  });

  const useDraftModel = () => {
    const localId = getModelId(draftModelId);
    const cloudId = CLOUD_CHOICES.find(
      ({ id }) => id === `cloud:${localId}`,
    )?.id;

    if (!cloudId) selectModel(draftModelId);
    else if (modelFilter === "cloud") selectModel(cloudId);
    else if (modelFilter === "local") selectModel(localId);
    else setAskPlace(true);
  };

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
                <SelectItem value="local">{t("Local models")}</SelectItem>
                <SelectItem value="cloud">{t("Cloud models")}</SelectItem>
                <SelectItem value="custom">Custom models</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {visibleModels.length > 0 ? (
            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,45fr)_1px_minmax(0,55fr)] grid-rows-[minmax(0,1fr)] gap-2 pr-0.5 pl-3">
              <ModelSelectionPanel
                selectedModelId={getModelId(draftModelId)}
                visibleModels={visibleModels}
                onModelSelect={setDraftModelId}
              />
              <Separator orientation="vertical" className="h-full" />
              <ModelDetailsPanel
                mode={
                  isCloud(draftModelId) || modelFilter === "cloud"
                    ? "cloud"
                    : "desktop"
                }
                modelName={selectedModelName}
                modelDescription={selectedModelDescription}
                previewPaths={previewPaths}
                hasPreview={hasPreview}
                isBeforePreviewUnavailable={isBeforePreviewUnavailable}
                isAfterPreviewUnavailable={isAfterPreviewUnavailable}
                onPreviewUnavailable={markPreviewUnavailable}
                onZoom={() => setZoomed(true)}
                showExamples={showExamples}
                example={example}
                onExampleChange={setExample}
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
            <Button size="sm" className="min-w-32" onClick={useDraftModel}>
              Use Model
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RunPlaceDialog
        open={askPlace}
        modelName={selectedModelName}
        onOpenChange={setAskPlace}
        onPick={(place) => {
          setAskPlace(false);
          const localId = getModelId(draftModelId);
          selectModel(place === "cloud" ? `cloud:${localId}` : localId);
        }}
      />

      {zoomed && (
        <ModelPreviewDialog
          modelName={selectedModelName}
          previewPaths={previewPaths}
          isBeforePreviewUnavailable={isBeforePreviewUnavailable}
          isAfterPreviewUnavailable={isAfterPreviewUnavailable}
          onPreviewUnavailable={markPreviewUnavailable}
          onClose={() => setZoomed(false)}
          showExamples={showExamples}
          example={example}
          onExampleChange={setExample}
          models={visibleModels.filter(({ kind }) => kind !== "custom")}
          modelId={getModelId(draftModelId)}
          onModelChange={setDraftModelId}
        />
      )}
    </div>
  );
};

export default SelectModelDialog;
