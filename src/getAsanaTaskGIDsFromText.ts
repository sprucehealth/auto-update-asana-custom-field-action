import * as core from '@actions/core';
import { findIgnoredRanges, normalizeNewlines, TextRange } from './stripIgnoredSections';

// Task IDs found in the text, one entry per matching line (not de-duplicated).
function extractTaskGIDs(text: string): string[] {
  return text
    .split('\r\n')
    .flatMap((line) => line.split('\n'))
    .flatMap((line) => {
      // Match task URLs with /task/{id} format first (most reliable)
      let match = line.match(/https:\/\/app.asana.com(?:.*?)\/(?:task|item)\/(?<taskGID>\d+)/);

      // If no match, try the old V0 format as fallback
      if (!match) {
        match = line.match(
          /https:\/\/app.asana.com(?:\/(?:[0-9]+|board|search|inbox))+(?:\/(?<taskGID>[0-9]+))+/
        );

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
      const { taskGID } = match.groups as { taskGID: string };
      return taskGID;
    });
}

function sortedUnique(gids: string[]): string[] {
  return Array.from(new Set(gids)).sort((a, b) => a.localeCompare(b));
}

const ASANA_URL_RE = /https:\/\/app\.asana\.com[^\s)<>\]"'|]*/g;

// Every task ID that has a link in the text, counting every URL (not just the first on a line).
function allTaskGIDs(text: string): Set<string> {
  const found = new Set(extractTaskGIDs(text));
  for (const [url] of text.matchAll(ASANA_URL_RE)) {
    extractTaskGIDs(url).forEach((gid) => found.add(gid));
  }
  return found;
}

function removeRanges(text: string, ranges: TextRange[]): string {
  let result = '';
  let cursor = 0;
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    result += text.slice(cursor, range.start) + '\n';
    cursor = Math.max(cursor, range.end);
  }
  return result + text.slice(cursor);
}

/**
 * Task IDs mentioned in a PR body (or commit message), minus IDs that are linked only under the
 * `Before Merge`, `After Merge` and `Reviewer Notes` sections (QA and similar tasks). The
 * candidates are the IDs the action has always found in the original text; an ID is ignored only
 * if no link to it exists outside the ignored ranges. If the body can't be parsed, nothing is
 * ignored.
 */
export function getAsanaTaskGIDsAndIgnoredFromText(text: string): {
  taskGIDs: string[];
  ignoredTaskGIDs: string[];
} {
  const candidates = sortedUnique(extractTaskGIDs(text));

  let ignoredTaskGIDs: string[] = [];
  try {
    const ranges = findIgnoredRanges(text);
    if (ranges.length > 0) {
      const outside = allTaskGIDs(removeRanges(normalizeNewlines(text), ranges));
      ignoredTaskGIDs = candidates.filter((gid) => !outside.has(gid));
    }
  } catch (error) {
    core.warning(
      `Could not parse the body to find ignored sections, using all Asana links: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  return {
    taskGIDs: candidates.filter((gid) => !ignoredTaskGIDs.includes(gid)),
    ignoredTaskGIDs,
  };
}

export function getAsanaTaskGIDsFromText(text: string): string[] {
  return getAsanaTaskGIDsAndIgnoredFromText(text).taskGIDs;
}
