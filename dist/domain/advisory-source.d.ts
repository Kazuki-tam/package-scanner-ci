/** Rights in the description of a vulnerability. The license asks to show them with it. */
export interface SourceNotice {
    text: string;
    license?: string;
    url?: string;
}
/** Who described a vulnerability, when it is not OSV. */
export interface AdvisorySource {
    name: string;
    /** The page of the record. Undefined when it does not look like one. */
    url?: string;
    notices: SourceNotice[];
}
/** Returns undefined for a finding of OSV, which has none. */
export declare function readSource(vulnerability: unknown): AdvisorySource | undefined;
/** Each notice once, because most findings have the same. */
export declare function describeNotices(sources: AdvisorySource[]): string[];
//# sourceMappingURL=advisory-source.d.ts.map