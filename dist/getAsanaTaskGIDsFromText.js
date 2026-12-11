"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAsanaTaskGIDsFromText = exports.getAsanaTaskGIDsAndIgnoredFromText = void 0;
const core = __importStar(require("@actions/core"));
const stripIgnoredSections_1 = require("./stripIgnoredSections");
// Task IDs found in the text, one entry per matching line (not de-duplicated).
function extractTaskGIDs(text) {
    return text
        .split('\r\n')
        .flatMap((line) => line.split('\n'))
        .flatMap((line) => {
        // Match task URLs with /task/{id} format first (most reliable)
        let match = line.match(/https:\/\/app.asana.com(?:.*?)\/(?:task|item)\/(?<taskGID>\d+)/);
        // If no match, try the old V0 format as fallback
        if (!match) {
            match = line.match(/https:\/\/app.asana.com(?:\/(?:[0-9]+|board|search|inbox))+(?:\/(?<taskGID>[0-9]+))+/);
            // For V0 format we need to make sure we're not matching workspace/project IDs
            // Only use this if we can't find a /task/ pattern in the URL
            if (match && line.includes('/task/')) {
                match = null; // Reset match as it's likely a workspace ID in a task URL
            }
        }
        // Also try to match item format: /inbox/<domainUser_id>/item/<item_id>
        if (!match) {
            match = line.match(/https:\/\/app.asana.com\/inbox\/\d+\/item\/(?<taskGID>\d+)/);
        }
        if (!match) {
            return [];
        }
        const { taskGID } = match.groups;
        return taskGID;
    });
}
function sortedUnique(gids) {
    return Array.from(new Set(gids)).sort((a, b) => a.localeCompare(b));
}
/**
 * Task IDs mentioned in a PR body (or commit message), minus IDs that occur only under the
 * `Before Merge`, `After Merge` and `Reviewer Notes` sections (QA and similar tasks). IDs are
 * always read from the original text; the ignored part is only used to subtract. If the body
 * can't be parsed, nothing is ignored.
 */
function getAsanaTaskGIDsAndIgnoredFromText(text) {
    const all = extractTaskGIDs(text);
    let ignoredOccurrences = [];
    try {
        ignoredOccurrences = extractTaskGIDs((0, stripIgnoredSections_1.findIgnoredText)(text));
    }
    catch (error) {
        core.warning(`Could not parse the body to find ignored sections, using all Asana links: ${error instanceof Error ? error.message : String(error)}`);
    }
    // An ID is ignored only if every occurrence of it is inside an ignored section.
    const countIn = (list, gid) => list.filter((g) => g === gid).length;
    const ignoredTaskGIDs = sortedUnique(ignoredOccurrences).filter((gid) => countIn(ignoredOccurrences, gid) >= countIn(all, gid));
    return {
        taskGIDs: sortedUnique(all).filter((gid) => !ignoredTaskGIDs.includes(gid)),
        ignoredTaskGIDs,
    };
}
exports.getAsanaTaskGIDsAndIgnoredFromText = getAsanaTaskGIDsAndIgnoredFromText;
function getAsanaTaskGIDsFromText(text) {
    return getAsanaTaskGIDsAndIgnoredFromText(text).taskGIDs;
}
exports.getAsanaTaskGIDsFromText = getAsanaTaskGIDsFromText;
