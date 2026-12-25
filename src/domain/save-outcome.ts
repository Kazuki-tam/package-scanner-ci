/** What the service says about saving a scan. Only `saved` has the address of the scan. */
export type SaveOutcome =
  | { status: "saved"; url: string }
  | { status: "refused"; code: string; message: string };

/** Returns undefined for an answer that does not tell. */
export function parseSaveOutcome(response: unknown, baseUrl: string): SaveOutcome | undefined {
  const save = (response as { save?: unknown } | null)?.save as
    | Record<string, unknown>
    | null
    | undefined;

  if (save?.status === "saved" && typeof save.url === "string") {
    // It becomes a link in the job summary, and an output that other steps use.
    return save.url.startsWith(`${baseUrl}/`) && /^[\w\-./:]+$/.test(save.url)
      ? { status: "saved", url: save.url }
      : undefined;
  }
  if (save?.status === "refused") {
    return {
      status: "refused",
      code: typeof save.code === "string" ? save.code : "",
      message: typeof save.message === "string" ? save.message : "The service gave no reason.",
    };
  }

  return undefined;
}
