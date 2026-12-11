"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripIgnoredSections = void 0;
// Sections of a PR body whose Asana links must not be treated as the implementation task
// (for example QA and Design QA tasks linked under "Before Merge").
const IGNORED_HEADING_TITLES = new Set(['before merge', 'after merge', 'reviewer notes']);
const HEADING_RE = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const RULE_RE = /^ {0,3}-{3,}[ \t]*$/;
function isIgnoredHeading(line) {
    const match = line.match(HEADING_RE);
    if (!match) {
        return false;
    }
    const title = match[1].trim().replace(/:$/, '').trim().toLowerCase();
    return IGNORED_HEADING_TITLES.has(title);
}
// Returns true if the line is still inside an HTML comment after it.
function endsInsideHtmlComment(line, startsInside) {
    let inside = startsInside;
    let index = 0;
    while (index < line.length) {
        if (inside) {
            const close = line.indexOf('-->', index);
            if (close === -1) {
                return true;
            }
            inside = false;
            index = close + 3;
        }
        else {
            const open = line.indexOf('<!--', index);
            if (open === -1) {
                return false;
            }
            inside = true;
            index = open + 4;
        }
    }
    return inside;
}
/**
 * Removes the `Before Merge`, `After Merge` and `Reviewer Notes` sections from a PR body.
 * A section starts at a heading (any level, case-insensitive, optional trailing colon) and ends
 * at the next heading of any level or a `---` horizontal rule (the terminating line is kept).
 * Headings and rules inside HTML comments or fenced code blocks are not recognised.
 */
function stripIgnoredSections(text) {
    const output = [];
    let inIgnoredSection = false;
    let inComment = false;
    let fence = null;
    for (const line of text.split(/\r?\n/)) {
        const startsInComment = inComment;
        const structural = !startsInComment && fence === null;
        if (structural) {
            if (inIgnoredSection && (HEADING_RE.test(line) || RULE_RE.test(line))) {
                inIgnoredSection = false;
            }
            if (!inIgnoredSection && isIgnoredHeading(line)) {
                inIgnoredSection = true;
            }
        }
        // Update comment/fence state for the next line.
        if (!startsInComment) {
            const fenceMatch = line.match(FENCE_RE);
            if (fence === null) {
                if (fenceMatch) {
                    fence = { char: fenceMatch[1][0], length: fenceMatch[1].length };
                }
            }
            else if (fenceMatch &&
                fenceMatch[1][0] === fence.char &&
                fenceMatch[1].length >= fence.length &&
                line.slice(line.indexOf(fenceMatch[1]) + fenceMatch[1].length).trim() === '') {
                fence = null;
            }
        }
        if (fence === null) {
            inComment = endsInsideHtmlComment(line, startsInComment);
        }
        if (!inIgnoredSection) {
            output.push(line);
        }
    }
    return output.join('\n');
}
exports.stripIgnoredSections = stripIgnoredSections;
