/** Leaves out everything that could end a link in Markdown. */
const URL_FORM = /^https:\/\/[\w.-]+\/[\w\-./%?=&]{0,300}$/;
const MAX_TEXT_LENGTH = 2000;
function toFields(value) {
    return typeof value === "object" && value !== null ? value : {};
}
function toText(value) {
    return typeof value === "string" && value.trim() ? value.slice(0, MAX_TEXT_LENGTH) : undefined;
}
function toUrl(value) {
    return typeof value === "string" && URL_FORM.test(value) ? value : undefined;
}
/** Returns undefined for a finding of OSV, which has none. */
export function readSource(vulnerability) {
    const { source: value } = toFields(vulnerability);
    if (typeof value !== "object" || value === null) {
        return undefined;
    }
    const source = toFields(value);
    return {
        name: toText(source.name) ?? "Source",
        url: toUrl(source.url),
        notices: (Array.isArray(source.notices) ? source.notices : []).flatMap((value) => {
            const notice = toFields(value);
            const text = toText(notice.text);
            return text ? [{ text, license: toText(notice.license), url: toUrl(notice.url) }] : [];
        }),
    };
}
/** Each notice once, because most findings have the same. */
export function describeNotices(sources) {
    const notices = sources.flatMap((source) => source.notices.map(({ text, license, url }) => [`${source.name}: ${text}`, license, url].filter(Boolean).join(" ")));
    return [...new Set(notices)];
}
//# sourceMappingURL=advisory-source.js.map