"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripIgnoredSections = void 0;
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
 * Removes the `Before Merge`, `After Merge` and `Reviewer Notes` sections from a PR body.
 * The body is parsed as CommonMark (via marked's lexer). A section starts at a heading (ATX or
 * Setext, any level) whose visible text matches, case-insensitively and ignoring a trailing colon.
 * It ends at the next heading of any level or a horizontal rule; that token is kept.
 * Within the section only list tokens are removed; paragraphs and other content are kept.
 * Headings inside HTML comments, code and list items are never treated as section boundaries.
 */
function stripIgnoredSections(text) {
    let inIgnoredSection = false;
    const kept = [];
    for (const token of (0, marked_1.lexer)(text)) {
        if (token.type === 'heading') {
            inIgnoredSection = isIgnoredHeading(token);
        }
        else if (token.type === 'hr') {
            inIgnoredSection = false;
        }
        // Inside an ignored section only list items (checklists, with their continuation lines and
        // nested lists) are dropped; a plain paragraph such as a bare implementation-task link stays.
        const dropped = inIgnoredSection && (token.type === 'list' || token.type === 'heading');
        if (!dropped) {
            kept.push(token.raw);
        }
    }
    return kept.join('');
}
exports.stripIgnoredSections = stripIgnoredSections;
