/**
 * Text from the API or from repository files, made safe for the places the
 * action prints it. Pull request authors control some of it.
 */

/** One line, without control, format, or line separator characters. */
function toSingleLine(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim();
}

/**
 * For text inside a log line. The runner accepts the legacy `##[command]` form
 * anywhere in a line, so it is broken up here.
 */
export function toSafeLogText(value: string): string {
  return toSingleLine(value).replaceAll("##[", "## [");
}

/** For the message of a workflow command such as `::warning::`. */
export function toSafeWorkflowCommandText(value: string): string {
  return toSafeLogText(value).replaceAll("%", "%25");
}

/** Encodes all ASCII punctuation, so neither Markdown nor HTML can be formed. */
export function toSafeMarkdownText(value: string): string {
  return toSingleLine(value).replace(
    /[!-/:-@[-`{-~]/g,
    (character) => `&#${character.charCodeAt(0)};`,
  );
}
