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
const FENCE_OPEN = /^ *(`{3,}|~{3,})/;
const FENCE_CLOSE = /^ *(`{3,}|~{3,})\s*$/;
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
 * Blanks HTML comments (outside fenced code, which may be nested in list items) with filler text
 * of the same length, so the parser never sees a heading or list inside one. Returns the blanked
 * text and the ranges that were blanked.
 *
 * A `<!--` inside an inline code span does not open a comment. A comment that is never closed
 * runs to the end only when `<!--` starts its line. An opener in the middle of a line only
 * closes at a `-->` before the next blank line (otherwise it is plain text, as on GitHub).
 */
function blankHtmlComments(source) {
    const lines = source.split('\n');
    const lineStarts = [];
    let offset = 0;
    for (const line of lines) {
        lineStarts.push(offset);
        offset += line.length + 1;
    }
    const comments = [];
    let fence = null;
    let lineIndex = 0;
    let col = 0;
    while (lineIndex < lines.length) {
        const line = lines[lineIndex];
        if (col === 0) {
            if (fence) {
                const close = line.match(FENCE_CLOSE);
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
        const startsLine = line.slice(0, opener).trim() === '';
        // `<!-->` and `<!--->` are complete comments, so the closer may overlap the opener's dashes.
        let closeAt = source.indexOf('-->', absOpener + 2);
        if (closeAt !== -1 && !startsLine) {
            const blankLine = source.slice(absOpener).search(/\n[ \t]*\n/);
            if (blankLine !== -1 && closeAt > absOpener + blankLine) {
                closeAt = -1;
            }
        }
        if (closeAt === -1) {
            if (startsLine) {
                comments.push({ start: absOpener, end: source.length });
                break;
            }
            col = opener + 4;
            continue;
        }
        const absEnd = closeAt + 3;
        comments.push({ start: absOpener, end: absEnd });
        // Continue scanning right after the comment.
        let next = lineIndex;
        while (next + 1 < lines.length && lineStarts[next + 1] <= absEnd) {
            next++;
        }
        lineIndex = next;
        col = absEnd - lineStarts[next];
    }
    let text = source;
    for (const range of comments) {
        text =
            text.slice(0, range.start) +
                blank(text.slice(range.start, range.end)) +
                text.slice(range.end);
    }
    return { text, comments };
}
const newlineCount = (text) => (text.match(/\n/g) ?? []).length;
/**
 * Returns the character ranges (in `normalizeNewlines(text)`) whose Asana links must be ignored:
 * for each `Before Merge`, `After Merge` or `Reviewer Notes` section, everything from its heading
 * through the end of the last list in the section (a list inside a blockquote counts, ending at
 * the list itself). That includes paragraphs, tables, sub-headings and link reference definitions
 * between checkboxes. Content after the last list, such as a bare implementation-task link, is not
 * included.
 *
 * The body is parsed as CommonMark (via marked's lexer). A heading matches on its visible text
 * (HTML comments excluded), case-insensitively, ignoring a trailing colon; ATX and Setext
 * headings both count. A section ends at the next heading of the same or a higher level, or a
 * horizontal rule (including a `---` that only looks like a Setext underline because a comment
 * sits above it). Headings inside HTML comments, code and list items are never section boundaries.
 *
 * Offsets come from locating each token's raw text in the source, which also covers text the
 * lexer emits no token for (link reference definitions). The body itself is never rebuilt.
 */
function findIgnoredRanges(text) {
    const original = normalizeNewlines(text);
    const { text: source, comments } = blankHtmlComments(original);
    const tokens = (0, marked_1.lexer)(source.trimEnd());
    const lineStarts = [0];
    for (let i = 0; i < source.length; i++) {
        if (source[i] === '\n') {
            lineStarts.push(i + 1);
        }
    }
    const lineOf = (offset) => {
        let line = 0;
        while (line + 1 < lineStarts.length && lineStarts[line + 1] <= offset) {
            line++;
        }
        return line;
    };
    // End offset of a token whose raw text starts on `startLine` (raw excludes any `> ` prefixes).
    const endOffsetFor = (startLine, raw) => {
        const lastLine = startLine + newlineCount(raw);
        if (raw.endsWith('\n')) {
            return lineStarts[lastLine] ?? source.length;
        }
        return (lineStarts[lastLine + 1] ?? source.length + 1) - 1;
    };
    // Start and end offset of every token in the source. Raw text is normally found verbatim; when
    // the parser changed it (e.g. stripped indentation) the span is placed by counting lines.
    let cursor = 0;
    const spans = tokens.map((token) => {
        let start = source.indexOf(token.raw, cursor);
        let end;
        if (start === -1) {
            const trimmed = token.raw.trimEnd();
            start = trimmed ? source.indexOf(trimmed, cursor) : -1;
            end = start === -1 ? -1 : start + trimmed.length;
        }
        else {
            end = start + token.raw.length;
        }
        if (start === -1) {
            start = cursor;
            end = Math.min(source.length, endOffsetFor(lineOf(cursor), token.raw));
        }
        cursor = Math.max(cursor, end);
        return { start, end };
    });
    // End offset of the last list inside a token that is, or quotes, a list (-1 if none).
    const lastListEnd = (token, startLine) => {
        if (token.type === 'list') {
            return endOffsetFor(startLine, token.raw);
        }
        if (token.type === 'blockquote') {
            let best = -1;
            let relativeLine = 0;
            for (const inner of token.tokens ?? []) {
                if (containsList(inner)) {
                    best = lastListEnd(inner, startLine + relativeLine);
                }
                relativeLine += newlineCount(inner.raw);
            }
            return best;
        }
        return -1;
    };
    // What a heading or rule token reads as once HTML comments are removed: a heading, a rule (a
    // `---` under a lone comment), or the token itself.
    const reclassify = (token, span) => {
        let cleaned = '';
        let pos = span.start;
        for (const range of comments) {
            if (range.end <= span.start || range.start >= span.end) {
                continue;
            }
            cleaned += original.slice(pos, Math.max(pos, range.start));
            pos = Math.min(span.end, range.end);
        }
        cleaned += original.slice(pos, span.end);
        const first = (0, marked_1.lexer)(cleaned).find((t) => t.type !== 'space');
        return first && (first.type === 'heading' || first.type === 'hr') ? first : token;
    };
    const ranges = [];
    let section = null;
    // A section with no list ignores nothing, not even a link in its heading.
    const closeSection = () => {
        if (section) {
            if (section.hasList) {
                ranges.push({ start: section.start, end: section.end });
            }
            section = null;
        }
    };
    tokens.forEach((original, index) => {
        const span = spans[index];
        const token = original.type === 'heading' || original.type === 'hr' ? reclassify(original, span) : original;
        if (token.type === 'heading') {
            const heading = token;
            if (section && heading.depth <= section.depth) {
                closeSection();
            }
            if (!section && isIgnoredHeading(heading)) {
                section = { depth: heading.depth, start: span.start, end: span.end, hasList: false };
            }
        }
        else if (token.type === 'hr') {
            closeSection();
        }
        else if (section && containsList(token)) {
            section.hasList = true;
            section.end = token.type === 'list' ? span.end : lastListEnd(token, lineOf(span.start));
        }
    });
    closeSection();
    return ranges;
}
exports.findIgnoredRanges = findIgnoredRanges;
