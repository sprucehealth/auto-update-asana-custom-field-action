import * as core from '@actions/core';
import { findIgnoredText } from './stripIgnoredSections';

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

/**
 * Task IDs mentioned in a PR body (or commit message), minus IDs that occur only under the
 * `Before Merge`, `After Merge` and `Reviewer Notes` sections (QA and similar tasks). IDs are
 * always read from the original text; the ignored part is only used to subtract. If the body
 * can't be parsed, nothing is ignored.
 */
export function getAsanaTaskGIDsAndIgnoredFromText(text: string): {
  taskGIDs: string[];
  ignoredTaskGIDs: string[];
} {
  const all = extractTaskGIDs(text);

  let ignoredOccurrences: string[] = [];
  try {
    ignoredOccurrences = extractTaskGIDs(findIgnoredText(text));
  } catch (error) {
    core.warning(
      `Could not parse the body to find ignored sections, using all Asana links: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  // An ID is ignored only if every occurrence of it is inside an ignored section.
  const countIn = (list: string[], gid: string): number => list.filter((g) => g === gid).length;
  const ignoredTaskGIDs = sortedUnique(ignoredOccurrences).filter(
    (gid) => countIn(ignoredOccurrences, gid) >= countIn(all, gid)
  );

  return {
    taskGIDs: sortedUnique(all).filter((gid) => !ignoredTaskGIDs.includes(gid)),
    ignoredTaskGIDs,
  };
}

export function getAsanaTaskGIDsFromText(text: string): string[] {
  return getAsanaTaskGIDsAndIgnoredFromText(text).taskGIDs;
}
