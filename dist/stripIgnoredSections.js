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
 * The text exactly as the Markdown parser sees it: normalized line endings, and leading tabs
 * expanded to four spaces (marked does this before tokenizing, so token text would otherwise not
 * occur in the source). Ranges from `findIgnoredRanges` index into this string.
 */
function normalizeNewlines(text) {
    return text
        .replace(/\r\n?/g, '\n')
        .replace(/^( *)(\t+)/gm, (_, spaces, tabs) => spaces + '    '.repeat(tabs.length));
}
exports.normalizeNewlines = normalizeNewlines;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;
// Replaces every character except newlines with a plain letter, so offsets and line structure stay
// the same and the comment reads as ordinary text. (Spaces would make an inline comment look like
// deep indentation, which marked treats as code and which then ends the surrounding list.)
function blank(text) {
    return text.replace(/[^\n]/g, 'x');
}
// Index ranges of inline code spans on one line, e.g. `<!--`.
function codeSpanRanges(line) {
    return [...line.matchAll(/(`+)[\s\S]*?\1/g)].map((m) => [
        m.index,
        m.index + m[0].length,
    ]);
}
/**
 * Blanks HTML comments (outside fenced code) with filler text of the same length, so the parser never
 * sees a heading or list inside one. A `<!--` inside an inline code span does not open a comment,
 * and a comment that is never closed runs to the end only when `<!--` starts its line.
 */
function blankHtmlComments(source) {
    const lines = source.split('\n');
    const lineStarts = [];
    let offset = 0;
    for (const line of lines) {
        lineStarts.push(offset);
        offset += line.length + 1;
    }
    let result = source;
    let fence = null;
    let lineIndex = 0;
    let col = 0;
    while (lineIndex < lines.length) {
        const line = lines[lineIndex];
        if (col === 0) {
            if (fence) {
                const close = line.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
                if (close && close[1][0] === fence.char && close[1].length >= fence.length) {
                    fence = null;
                }
                lineIndex++;
                continue;
            }
            const open = line.match(FENCE_OPEN);
            if (open && !(open[1][0] === '`' && line.slice(open[0].length).includes('`'))) {
                fence = { char: open[1][0], length: open[1].length };
                lineIndex++;
                continue;
            }
        }
        const spans = codeSpanRanges(line);
        let opener = line.indexOf('<!--', col);
        while (opener !== -1 && spans.some(([from, to]) => opener >= from && opener < to)) {
            opener = line.indexOf('<!--', opener + 4);
        }
        if (opener === -1) {
            lineIndex++;
            col = 0;
            continue;
        }
        const absOpener = lineStarts[lineIndex] + opener;
        const closeAt = source.indexOf('-->', absOpener + 4);
        if (closeAt === -1) {
            if (line.slice(0, opener).trim() === '') {
                result = result.slice(0, absOpener) + blank(result.slice(absOpener));
                break;
            }
            col = opener + 4;
            continue;
        }
        const absEnd = closeAt + 3;
        result =
            result.slice(0, absOpener) + blank(result.slice(absOpener, absEnd)) + result.slice(absEnd);
        // Continue scanning right after the comment.
        let next = lineIndex;
        while (next + 1 < lines.length && lineStarts[next + 1] <= absEnd) {
            next++;
        }
        lineIndex = next;
        col = absEnd - lineStarts[next];
    }
    return result;
}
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
    const source = blankHtmlComments(normalizeNewlines(text));
    const tokens = (0, marked_1.lexer)(source);
    // Start and end offset of every token in the source.
    let cursor = 0;
    const spans = tokens.map((token) => {
        const found = source.indexOf(token.raw, cursor);
        if (found === -1) {
            throw new Error('could not locate a Markdown token in the body');
        }
        const start = found;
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
