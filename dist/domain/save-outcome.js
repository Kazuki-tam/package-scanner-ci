/** Returns undefined for an answer that does not tell. */
export function parseSaveOutcome(response, baseUrl) {
    const save = response?.save;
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
//# sourceMappingURL=save-outcome.js.map