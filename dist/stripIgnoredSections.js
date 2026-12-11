"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findIgnoredRanges = exports.normalizeNewlines = void 0;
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
// True for a list, or a blockquote that contains a list at any depth.
function containsList(token) {
    if (token.type === 'list') {
        return true;
    }
    if (token.type === 'blockquote') {
        return (token.tokens ?? []).some(containsList);
    }
    return false;
}
/**
 * Line endings as the Markdown parser sees them. Ranges from `findIgnoredRanges` index into
 * this normalized text.
 */
function normalizeNewlines(text) {
    return text.replace(/\r\n?/g, '\n');
}
exports.normalizeNewlines = normalizeNewlines;
/**
 * Returns the character ranges (in `normalizeNewlines(text)`) whose Asana links must be ignored:
 * for each `Before Merge`, `After Merge` or `Reviewer Notes` section, everything from its heading
 * through the end of the last list in the section (a list inside a blockquote counts). That
 * includes paragraphs, tables, sub-headings and link reference definitions between checkboxes.
 * Content after the last list, such as a bare implementation-task link, is not included.
 *
 * The body is parsed as CommonMark (via marked's lexer). A heading matches on its visible text,
 * case-insensitively, ignoring a trailing colon; ATX and Setext headings both count. A section
 * ends at the next heading of the same or a higher level, or a horizontal rule. Headings inside
 * HTML comments, code and list items are never section boundaries.
 *
 * Offsets come from locating each token's raw text in the source, which also covers text the
 * lexer emits no token for (link reference definitions). The body itself is never rebuilt.
 */
function findIgnoredRanges(text) {
    const source = normalizeNewlines(text);
    const tokens = (0, marked_1.lexer)(source);
    // Start and end offset of every token in the source.
    let cursor = 0;
    const spans = tokens.map((token) => {
        const found = source.indexOf(token.raw, cursor);
        const start = found === -1 ? cursor : found;
        const end = start + token.raw.length;
        cursor = end;
        return { start, end };
    });
    const ranges = [];
    let section = null;
    const closeSection = () => {
        if (!section) {
            return;
        }
        // Without a list only the heading itself is ignored.
        const last = section.lastList >= 0 ? section.lastList : section.start;
        ranges.push({ start: spans[section.start].start, end: spans[last].end });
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
        else if (section && containsList(token)) {
            section.lastList = index;
        }
    });
    closeSection();
    return ranges;
}
exports.findIgnoredRanges = findIgnoredRanges;
