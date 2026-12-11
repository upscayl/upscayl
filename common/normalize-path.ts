import path from "path";

export default function normalizePath(filePath: string): string {
  return path.normalize(filePath);
}
