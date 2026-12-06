import path from "path";

/**
 * Decodes the path part of a `file:///` or `public:///` URL built with `sanitizePath`.
 * `sanitizePath` encodes with `encodeURIComponent`, so only `decodeURIComponent` reverses it
 * exactly (`decodeURI` leaves `%23`, `%3F`, `%3A` and similar encoded).
 * Returns the path without leading slashes.
 */
export function decodeUrlPath(url: string, scheme: string): string {
  // Names are encoded, so a literal `?` or `#` is URL syntax, not part of the name.
  const encoded = url
    .slice(`${scheme}:`.length)
    .replace(/[?#].*$/, "")
    .replace(/^\/+/, "");

  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

export default function fileUrlToPath(url: string): string {
  const decoded = decodeUrlPath(url, "file");

  if (process.platform === "win32") {
    // `C:/...` stays as is; anything else is a UNC path (`//server/share`).
    return path.normalize(
      /^[a-zA-Z]:/.test(decoded) ? decoded : `//${decoded}`,
    );
  }
  return path.normalize(`/${decoded}`);
}
