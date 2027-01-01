/** The start of an address. JSON can hold its slashes as `\/`. */
const ADDRESS_START = /:\\?\/\\?\//;
/** A text without a break. Quotes end it, and so does the backslash in front of an escaped one. */
const WORD = /(?:[^\s"'\\]|\\(?:\/|u[\da-f]{4}))+/gi;
/**
 * Takes user names, passwords and queries out of addresses, such as that of a private index in a
 * requirements.txt, or of a git repository in a package.json. The service needs none of them.
 */
export function removeCredentials(content) {
    return (content
        // First on their own, because a password can hold the characters that end an address below.
        .replace(/(:\\?\/\\?\/)[^\s/"]*@/g, "$1")
        // Yarn 2+ records the address of an archive inside of another one, and encodes it for that.
        .replace(/(%3A%2F%2F)(?:(?!%2F)[^\s"/#&])*(?:%40|@)/gi, "$1")
        .replace(/(%3A%2F%2F(?:(?!%3F|%3A%2F%2F)[^\s"/#&])*)%3F(?:(?!%23)[^\s"#&:])*/gi, "$1")
        .replace(WORD, removeQuery));
}
function removeQuery(word) {
    const start = word.search(ADDRESS_START);
    const query = start === -1 ? -1 : word.indexOf("?", start);
    if (query === -1)
        return word;
    const fragment = word.indexOf("#", query);
    const end = fragment === -1 ? findQueryEnd(word, query) : fragment;
    return word.slice(0, query) + word.slice(end);
}
/**
 * Where a query ends that no quotes end. In the YAML of pnpm, the peers of a package, such as
 * `(react@19.0.0)`, or the punctuation of the file can follow.
 */
function findQueryEnd(word, query) {
    const peers = word.slice(query).search(/\((?=[^()]+@)/);
    if (peers !== -1)
        return query + peers;
    let end = word.length;
    while (end > query && ":,]})".includes(word[end - 1]))
        end -= 1;
    return end;
}
//# sourceMappingURL=credentials.js.map