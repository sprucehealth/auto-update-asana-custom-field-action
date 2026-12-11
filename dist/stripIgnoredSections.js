"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findIgnoredText = void 0;
const marked_1 = require("marked");
// Sections of a PR body whose Asana links must not be treated as the implementation task
// (for example QA and Design QA tasks linked under "Before Merge").
const IGNORED_HEADING_TITLES = new Set(['before merge', 'after merge', 'reviewer notes']);
// The text a reader sees for a heading, e.g. `[Reviewer Notes](url)` -> `Reviewer Notes`.
function visibleText(tokens, fallback) {
    if (!tokens) {
        return fallback;
    }
    return tokens
        .map((token) => {
        const inner = token.tokens;
        if (inner) {
            return visibleText(inner, '');
        }
        if (token.type === 'html') {
            return '';
        }
        return 'text' in token ? String(token.text) : '';
    })
        .join('');
}
function isIgnoredHeading(heading) {
    const title = visibleText(heading.tokens, heading.text)
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/:$/, '')
        .trim()
        .toLowerCase();
    return IGNORED_HEADING_TITLES.has(title);
}
/**
 * Returns the parts of a PR body whose Asana links must be ignored: for each `Before Merge`,
 * `After Merge` or `Reviewer Notes` section, everything from its heading through the end of the
 * last list in the section (so paragraphs, tables and sub-headings between checkboxes are
 * included). Content after the last list, such as a bare implementation-task link, is not.
 *
 * The body is parsed as CommonMark (via marked's lexer). A heading matches on its visible text,
 * case-insensitively, ignoring a trailing colon; ATX and Setext headings both count. A section
 * ends at the next heading of the same or a higher level, or a horizontal rule. Headings inside
 * HTML comments, code and list items are never section boundaries.
 *
 * The result is only meant for finding which links to ignore; the body itself is never rebuilt.
 */
function findIgnoredText(text) {
    const ignored = [];
    let section = null;
    const tokens = (0, marked_1.lexer)(text);
    const closeSection = () => {
        if (!section) {
            return;
        }
        // Without a list only the heading itself is ignored.
        const end = section.lastList >= 0 ? section.lastList : section.start;
        ignored.push(tokens
            .slice(section.start, end + 1)
            .map((token) => token.raw)
            .join(''));
        section = null;
    };
    tokens.forEach((token, index) => {
        if (token.type === 'heading') {
            const heading = token;
            if (section && heading.depth <= section.depth) {
                closeSection();
            }
            if (!section && isIgnoredHeading(heading)) {
                section = { depth: heading.depth, start: index, lastList: -1 };
            }
        }
        else if (token.type === 'hr') {
            closeSection();
        }
        else if (token.type === 'list' && section) {
            section.lastList = index;
        }
    });
    closeSection();
    return ignored.join('\n');
}
exports.findIgnoredText = findIgnoredText;
