/**
 * Text from the API or from repository files, made safe for the places the
 * action prints it. Pull request authors control some of it.
 */
/**
 * For text inside a log line. The runner accepts the legacy `##[command]` form
 * anywhere in a line, so it is broken up here.
 */
export declare function toSafeLogText(value: string): string;
/** For the message of a workflow command such as `::warning::`. */
export declare function toSafeWorkflowCommandText(value: string): string;
/** Encodes all ASCII punctuation, so neither Markdown nor HTML can be formed. */
export declare function toSafeMarkdownText(value: string): string;
//# sourceMappingURL=safe-text.d.ts.map