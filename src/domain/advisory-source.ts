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

/** Leaves out everything that could end a link in Markdown. */
const URL_FORM = /^https:\/\/[\w.-]+\/[\w\-./%?=&]{0,300}$/;
const MAX_TEXT_LENGTH = 2000;

type Fields = Record<string, unknown>;

function toFields(value: unknown): Fields {
  return typeof value === "object" && value !== null ? (value as Fields) : {};
}

function toText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.slice(0, MAX_TEXT_LENGTH) : undefined;
}

function toUrl(value: unknown): string | undefined {
  return typeof value === "string" && URL_FORM.test(value) ? value : undefined;
}

/** Returns undefined for a finding of OSV, which has none. */
export function readSource(vulnerability: unknown): AdvisorySource | undefined {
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
export function describeNotices(sources: AdvisorySource[]): string[] {
  const notices = sources.flatMap((source) =>
    source.notices.map(({ text, license, url }) =>
      [`${source.name}: ${text}`, license, url].filter(Boolean).join(" "),
    ),
  );
  return [...new Set(notices)];
}
