/** What the service says about saving a scan. Only `saved` has the address of the scan. */
export type SaveOutcome = {
    status: "saved";
    url: string;
} | {
    status: "refused";
    code: string;
    message: string;
};
/** Returns undefined for an answer that does not tell. */
export declare function parseSaveOutcome(response: unknown, baseUrl: string): SaveOutcome | undefined;
//# sourceMappingURL=save-outcome.d.ts.map