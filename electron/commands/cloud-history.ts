import { dialog, type IpcMainInvokeEvent } from "electron";
import {
  collection,
  doc,
  documentId,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
} from "firebase/firestore";

import type {
  CloudHistoryCursor,
  CloudHistoryPage,
} from "../../common/types/types";
import { auth, desktopDb } from "../utils/firebase";
import { cloudHistoryInputs } from "../../database/history";
import { downloadResult } from "./cloud-upscayl";

const pageSize = 12;

export async function getCloudHistory(
  _: IpcMainInvokeEvent,
  cursor?: CloudHistoryCursor,
): Promise<CloudHistoryPage> {
  const user = auth.currentUser;

  if (!user) throw new Error("Sign in to view Cloud history.");

  const { docs } = await getDocsFromServer(
    query(
      collection(desktopDb, "users", user.uid, "tasks"),
      where("expired", "==", false),
      where("isUrl", "==", false),
      where("status", "in", ["PROCESSING", "PROCESSED", "PROCESS_FAILED"]),
      orderBy("createdAt", "desc"),
      orderBy(documentId(), "desc"),
      ...(cursor
        ? [
            startAfter(
              new Timestamp(cursor.seconds, cursor.nanoseconds),
              cursor.id,
            ),
          ]
        : []),
      limit(pageSize + 1),
    ),
  );

  if (auth.currentUser !== user) throw new Error("Cloud account changed.");

  const items: CloudHistoryPage["items"] = [];
  const inputs = cloudHistoryInputs(docs.map((snapshot) => snapshot.id));

  for (const snapshot of docs.slice(0, pageSize)) {
    const task = snapshot.data();
    const complete = task.status === "PROCESSED";
    const files = task.files?.length ? task.files : [{}];

    for (const [index, file] of files.entries()) {
      items.push({
        kind: "cloud",
        id: `${snapshot.id}:${index}`,
        batchCount: 1,
        batchId: null,
        inputPath: index === 0 ? inputs.get(snapshot.id) : undefined,

        settings: {
          model: typeof task.model === "string" ? task.model : undefined,
          scale: String(task.scale ?? ""),
        },

        taskId: snapshot.id,
        index,
        name: String(file.originalFileName || file.fileName || snapshot.id),
        createdAt: task.createdAt.toMillis(),

        status: complete
          ? "Completed"
          : task.status === "PROCESS_FAILED"
            ? "Failed"
            : "Processing",

        thumbnail:
          complete &&
          typeof file.thumbnailLink === "string" &&
          file.thumbnailLink.startsWith("https://")
            ? file.thumbnailLink
            : undefined,

        resultUrl:
          complete &&
          typeof file.downloadLink === "string" &&
          file.downloadLink.startsWith("https://")
            ? file.downloadLink
            : undefined,
      });
    }
  }

  if (docs.length <= pageSize) return { items };

  const last = docs[pageSize - 1];
  const { seconds, nanoseconds } = last.get("createdAt");

  return { items, next: { seconds, nanoseconds, id: last.id } };
}

export async function downloadCloudResult(
  _: IpcMainInvokeEvent,
  { taskId, index }: { taskId: string; index: number },
) {
  const user = auth.currentUser;

  if (
    !user ||
    typeof taskId !== "string" ||
    !taskId ||
    taskId.includes("/") ||
    !Number.isSafeInteger(index) ||
    index < 0
  ) {
    throw new Error("Invalid Cloud task.");
  }

  const task = (
    await getDocFromServer(doc(desktopDb, "users", user.uid, "tasks", taskId))
  ).data();

  const file = task?.files?.[index];

  if (
    auth.currentUser !== user ||
    task?.status !== "PROCESSED" ||
    !file?.downloadLink
  ) {
    throw new Error("Cloud result unavailable.");
  }

  const extension = new URL(file.downloadLink).pathname.split(".").pop();

  if (!extension || !/^(png|jpe?g|webp)$/i.test(extension)) {
    throw new Error("Invalid Cloud image format.");
  }

  const name = String(file.originalFileName || file.fileName || "image")
    .replace(/\.[^.]+$/, "")
    .replace(/[^\p{L}\p{N} _-]/gu, "_")
    .slice(0, 60);

  const { filePath } = await dialog.showSaveDialog({
    defaultPath: `${name}_upscayl_cloud.${extension}`,
    filters: [{ name: "Image", extensions: [extension] }],
  });

  if (!filePath || auth.currentUser !== user) return;

  await downloadResult(
    file.downloadLink,
    filePath,
    true,
    AbortSignal.timeout(300_000),
  );
}
