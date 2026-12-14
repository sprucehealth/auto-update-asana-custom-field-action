import { readFileSync } from 'fs';
import { join } from 'path';
import {
  getAsanaTaskGIDsAndIgnoredFromText,
  getAsanaTaskGIDsFromText,
} from './getAsanaTaskGIDsFromText';
import { findIgnoredRanges } from './stripIgnoredSections';

const link = (gid: string): string => `https://app.asana.com/0/1200/${gid}`;
const taskLink = (gid: string): string => `https://app.asana.com/1/2/project/3/task/${gid}`;
const ids = getAsanaTaskGIDsFromText;

describe('section headings', () => {
  it('leaves bodies without ignored sections alone', () => {
    const body = `## Author's Notes\n${link('111')}\n\nbare ${link('222')}`;
    expect(findIgnoredRanges(body)).toEqual([]);
    expect(ids(body)).toEqual(['111', '222']);
  });

  it.each([
    '# Before Merge',
    '###### After Merge',
    '## REVIEWER NOTES',
    '## Before Merge:',
    '## after merge  ',
    '## Reviewer Notes ##',
    '## [Reviewer Notes](https://example.com)',
  ])('recognises heading %s', (heading) => {
    expect(ids(`${heading}\n\n- ${link('1')}\n`)).toEqual([]);
  });

  it('does not treat similar headings as ignored', () => {
    expect(ids(`## Before Merge Checklist\n\n- ${link('1')}\n`)).toEqual(['1']);
  });

  it('starts a section at a Setext heading', () => {
    expect(ids(`Before Merge\n============\n\n- ${link('1')}\n\n## Other\n\n${link('2')}`)).toEqual(
      ['2']
    );
  });

  it('does not start a section from a heading inside a comment, fence or inline code', () => {
    const body = `<!--\n## Before Merge\n-->\n\n- ${link('1')}\n\n\`\`\`\n## After Merge\n\`\`\`\n\n- ${link('2')}\n\n\`<!--\` ${link('3')}`;
    expect(ids(body)).toEqual(['1', '2', '3']);
  });
});

describe('what is ignored', () => {
  it('drops links in checklist items, nested lists and continuation lines', () => {
    const body = [
      '## Before Merge',
      '',
      '- [ ] Validate',
      `  - [ ] ${link('1')}`,
      `    - ${link('2')}`,
      '- [ ] wrapped item',
      `  continues here ${link('3')}`,
    ].join('\n');
    expect(ids(body)).toEqual([]);
  });

  it('keeps a bare link after a blank line following the list', () => {
    const body = `## Before Merge\n\n- [ ] Validate ${link('1')}\n- [ ] Design QA ${link('2')}\n\n${link('3')}\n`;
    expect(ids(body)).toEqual(['3']);
  });

  it('drops a link on the line right after the list (lazy continuation) and reports it', () => {
    const body = `## Before Merge\n\n- [ ] QA not recommended\nAsana: ${link('1')}\n`;
    expect(getAsanaTaskGIDsAndIgnoredFromText(body)).toEqual({
      taskGIDs: [],
      ignoredTaskGIDs: ['1'],
    });
  });

  it('drops a paragraph between two checkboxes (frontend #9036 shape)', () => {
    const body = [
      '# Before Merge',
      '',
      '- [ ] Set up the analytics config',
      '',
      'QA Task for Kanika:',
      `[Validate the thing](${taskLink('1213347057443927')})`,
      '',
      '- [ ] Another step',
      '',
      `Implementation: ${taskLink('42')}`,
    ].join('\n');
    expect(ids(body)).toEqual(['42']);
  });

  it('drops a table, blockquote and sub-heading inside the checklist', () => {
    const body = [
      '## Before Merge',
      '',
      '- [ ] one',
      '',
      '| a | b |',
      '|---|---|',
      `| x | ${link('1')} |`,
      '',
      `> quoted ${link('2')}`,
      '',
      '### QA',
      '',
      `${link('3')}`,
      '',
      '- [ ] two',
    ].join('\n');
    expect(ids(body)).toEqual([]);
  });

  it('keeps a link that also appears outside an ignored section', () => {
    const body = `## Author's Notes\n\n${link('1')}\n\n## Before Merge\n\n- [ ] ${link('1')}\n- [ ] ${link('2')}\n`;
    expect(ids(body)).toEqual(['1']);
  });

  it('keeps prose with no list under Reviewer Notes', () => {
    expect(ids(`## Reviewer Notes\n\nSee ${link('1')}\n`)).toEqual(['1']);
  });

  it('ends a section at a heading of the same or higher level, or a rule', () => {
    expect(ids(`## Before Merge\n\n- ${link('1')}\n\n## Other\n\n- ${link('2')}`)).toEqual(['2']);
    expect(ids(`### Before Merge\n\n- ${link('1')}\n\n# Other\n\n- ${link('2')}`)).toEqual(['2']);
    expect(ids(`## Before Merge\n\n- ${link('1')}\n\n---\n\n- ${link('2')}`)).toEqual(['2']);
    expect(ids(`## Before Merge\n\n- ${link('1')}\n\nOther\n-----\n\n- ${link('2')}`)).toEqual([
      '2',
    ]);
  });

  it('does not end a section at a deeper heading, or at headings inside fences/comments', () => {
    const body = [
      '## Before Merge',
      '',
      '```',
      '## Not a heading',
      '---',
      '```',
      '',
      '<!--',
      '## Also not a heading',
      '-->',
      '',
      `- ${link('1')}`,
      '',
      '## Done',
      '',
      link('2'),
    ].join('\n');
    expect(ids(body)).toEqual(['2']);
  });

  it('ignores a fenced heading in a list item and inline code that looks like markup', () => {
    const body = [
      '## Before Merge',
      '',
      '- step',
      '  ```',
      '  ## Example',
      '  ```',
      `- \`<!--\` \`\`\`x\`\`\` ${link('1')}`,
      '',
      '## Other',
      '',
      link('2'),
    ].join('\n');
    expect(ids(body)).toEqual(['2']);
  });

  it('handles CRLF line endings and multiple sections', () => {
    const body = `## Author's Notes\r\n\r\n${link('1')}\r\n\r\n## Before Merge\r\n\r\n- ${link('2')}\r\n\r\n## After Merge\r\n\r\n- ${link('3')}\r\n\r\n## Other\r\n\r\n${link('4')}`;
    expect(ids(body)).toEqual(['1', '4']);
  });
});

describe('review round 2', () => {
  it('ignores a reference definition placed between checkboxes', () => {
    const body = `## Before Merge\n\n- [ ] Run [QA][qa]\n\n[qa]: ${taskLink('200')}\n\n- [ ] Sign off\n\n${link('300')}\n`;
    expect(ids(body)).toEqual(['300']);
  });

  it('keeps an implementation ID when two URLs share a line and one repeats in a checkbox', () => {
    const body = `Implements ${link('100')} and ${link('101')}\n\n## Before Merge\n\n- [ ] ${link('101')}\n`;
    expect(ids(body)).toEqual(['100', '101']);
  });

  it('treats a list inside a blockquote as the last list', () => {
    const body = `## Before Merge\n\n- [ ] one\n\n> - [ ] Design QA ${link('200')}\n\n${link('300')}\n`;
    expect(ids(body)).toEqual(['300']);
  });
});

describe('never rebuilds the body', () => {
  it('keeps a link reference definition outside the sections', () => {
    const body = `Implements [the task][t].\n\n[t]: ${taskLink('100')}\n\n## Before Merge\n\n- ${link('200')}\n`;
    expect(ids(body)).toEqual(['100']);
  });

  it('keeps a link reference definition when there are no sections', () => {
    expect(ids(`Implements [the task][t].\n\n[t]: ${taskLink('100')}\n`)).toEqual(['100']);
  });
});

describe('getAsanaTaskGIDsFromText', () => {
  it('ignores QA links in a full template body but keeps the rest', () => {
    const body = [
      `## Author's Notes`,
      '',
      `Implements ${taskLink('100')}`,
      '',
      '## Before Merge',
      '',
      `- [ ] Validate ${taskLink('200')}`,
      `- [ ] Design QA ${link('300')}`,
      '',
      '## Reviewer Notes',
      '',
      `- ${link('400')}`,
      '',
      '---',
      '',
      `bare ${link('500')}`,
    ].join('\n');
    expect(ids(body)).toEqual(['100', '500']);
  });

  it('still finds links in a body with no sections', () => {
    expect(ids(`${taskLink('7')}\n${taskLink('7')}`)).toEqual(['7']);
  });
});

describe('tab-indented lines', () => {
  const tabFence = (count: number): string[] => [
    '```',
    ...Array.from({ length: count }, () => '\tindented'),
    '```',
  ];

  it('keeps ranges correct after a fenced snippet with one tab-indented line', () => {
    const body = [
      "## Author's Notes",
      '',
      ...tabFence(1),
      '',
      '## Before Merge',
      '',
      `- [ ] QA ${link('200')}`,
      '',
      link('300'),
    ].join('\n');
    expect(getAsanaTaskGIDsAndIgnoredFromText(body)).toEqual({
      taskGIDs: ['300'],
      ignoredTaskGIDs: ['200'],
    });
  });

  it('does not invert the result after many tab-indented lines', () => {
    const body = [
      ...tabFence(6),
      '',
      '## Before Merge',
      `- [ ] QA ${link('200')}`,
      '',
      `Asana: ${link('300')}`,
    ].join('\n');
    expect(getAsanaTaskGIDsAndIgnoredFromText(body)).toEqual({
      taskGIDs: ['300'],
      ignoredTaskGIDs: ['200'],
    });
  });

  it('keeps a bare link after a tab-nested checkbox', () => {
    const body = `## Before Merge\n\n- [ ] parent\n\t- [ ] QA ${link('200')}\n\n${link('300')}\n`;
    expect(getAsanaTaskGIDsAndIgnoredFromText(body)).toEqual({
      taskGIDs: ['300'],
      ignoredTaskGIDs: ['200'],
    });
  });
});

describe('HTML comments', () => {
  it('does not let a heading inside a comment right after a list item end the section', () => {
    const body = `## Before Merge\n- [ ] QA ${link('2')}\n<!--\n## Hidden\n-->\n- [ ] Design QA ${link('3')}\n`;
    expect(ids(body)).toEqual([]);
  });

  it('does not open a comment for <!-- inside an inline code span', () => {
    const body = `## Before Merge\n- [ ] use \`<!--\` QA ${link('2')}\n\n${link('3')}\n<!-- x -->\n`;
    expect(ids(body)).toEqual(['3']);
  });
});

describe('inline comments in a checklist item', () => {
  it('keeps the whole item (including text after a multi-line comment) in the list', () => {
    const body = `# Before Merge\n\n- [x] QA <!-- if not obvious,\nadd links below --> [Validate x](${taskLink('200')}\nmore text\nlast line)\n\n# Asana\n\n${taskLink('300')}\n`;
    expect(getAsanaTaskGIDsAndIgnoredFromText(body)).toEqual({
      taskGIDs: ['300'],
      ignoredTaskGIDs: ['200'],
    });
  });
});

describe('level-1 Before Merge (recorded decision)', () => {
  it('ignores lists in later ## sections until a heading of the same or higher level', () => {
    const body = `# Before Merge\n\n- [ ] step\n\n## Author's Notes\n\n- Implements ${link('100')}\n`;
    expect(getAsanaTaskGIDsAndIgnoredFromText(body)).toEqual({
      taskGIDs: [],
      ignoredTaskGIDs: ['100'],
    });
  });
});

describe('shared fixtures', () => {
  interface Fixture {
    name: string;
    body: string;
    ids: string[];
    ignored: string[];
  }
  const fixtures: Fixture[] = JSON.parse(
    readFileSync(join(__dirname, 'asana-sections.fixtures.json'), 'utf8')
  );
  // This action reads at most one task ID per line (existing behavior, unchanged from main),
  // so for two links on one line the second is not seen.
  const actionSpecific: Record<string, { ids: string[]; ignored: string[] }> = {
    'no sections keeps everything': { ids: ['8'], ignored: [] },
    // The second link on the checkbox line is never a candidate, so it is not reported either.
    'an ID present both inside and outside is kept': { ids: ['1'], ignored: [] },
  };

  it.each(fixtures.map((f) => [f.name, f] as const))('%s', (_name, fixture) => {
    const expected = actionSpecific[fixture.name] ?? fixture;
    const result = getAsanaTaskGIDsAndIgnoredFromText(fixture.body);
    expect(result.taskGIDs).toEqual(expected.ids);
    expect(result.ignoredTaskGIDs).toEqual(expected.ignored);
  });
});

describe('round 3 review repros', () => {
  const result = getAsanaTaskGIDsAndIgnoredFromText;

  it('recognises a heading that carries an HTML comment', () => {
    const body = `## Before Merge <!-- required -->\n\n- [ ] QA ${link('2')}`;
    expect(result(body)).toEqual({ taskGIDs: [], ignoredTaskGIDs: ['2'] });
  });

  it('does not throw for a body ending in an empty checkbox', () => {
    const body = `## Before Merge\n- [ ] QA ${link('2')}\n- [ ] `;
    expect(result(body)).toEqual({ taskGIDs: [], ignoredTaskGIDs: ['2'] });
  });

  it('does not throw for a body ending in a heading plus a space', () => {
    const body = `## Before Merge\n- [ ] QA ${link('2')}\n\n## After Merge\n `;
    expect(result(body)).toEqual({ taskGIDs: [], ignoredTaskGIDs: ['2'] });
  });

  it('does not throw for an indented line directly above ---', () => {
    const body = `Intro\n    indented\n---\n\n## Before Merge\n- [ ] QA ${link('2')}`;
    expect(result(body)).toEqual({ taskGIDs: [], ignoredTaskGIDs: ['2'] });
  });

  it('treats --- under a lone comment as a rule that ends a level-1 section', () => {
    const body = `# Before Merge\n\n- [ ] QA ${link('2')}\n\nImplementation: ${link('5')}\n\n<!-- CURSOR_SUMMARY -->\n---\n\n> [!NOTE]\n> - bullet`;
    expect(result(body)).toEqual({ taskGIDs: ['5'], ignoredTaskGIDs: ['2'] });
  });

  it('does not pair a mid-line <!-- with a --> in a later block', () => {
    const body = `## Before Merge\n- [ ] QA ${link('2')} use <!-- to hide\n\n## Author's Notes\n<!-- describe -->\n\n- Implements ${link('5')}`;
    expect(result(body)).toEqual({ taskGIDs: ['5'], ignoredTaskGIDs: ['2'] });
  });

  it('does not read a <!-- inside a fenced example nested in a list item as a comment', () => {
    const body = `## Before Merge\n\n- step\n\n    \`\`\`html\n    <!-- example\n    \`\`\`\n\n- [ ] QA ${link('2')}\n\n${link('5')}\n`;
    expect(result(body)).toEqual({ taskGIDs: ['5'], ignoredTaskGIDs: ['2'] });
  });

  it('reads the two cells of a compact table row as separate URLs', () => {
    const body = `| a | b |\n|---|---|\n|${link('1')}|${link('2')}|\n\n## Before Merge\n\n- [ ] QA ${link('2')}\n`;
    expect(result(body)).toEqual({ taskGIDs: ['1', '2'], ignoredTaskGIDs: [] });
  });

  it('ends the range at a blockquoted list, not at the end of the quote', () => {
    const body = `## Before Merge\n\n> - QA ${link('3')}\n>\n> Implements ${link('4')}\n`;
    expect(result(body)).toEqual({ taskGIDs: ['4'], ignoredTaskGIDs: ['3'] });
  });
  it('keeps a task linked in the heading of a section with no list', () => {
    const body = `## [Reviewer Notes](${link('300')})\n\nJust prose.\n`;
    expect(result(body)).toEqual({ taskGIDs: ['300'], ignoredTaskGIDs: [] });
  });
  it('treats <!--> as a complete comment', () => {
    const body = `intro\n\n<!-->\n\n## Before Merge\n- [ ] QA ${link('2')}\n\nimpl ${link('5')}\n`;
    expect(result(body)).toEqual({ taskGIDs: ['5'], ignoredTaskGIDs: ['2'] });
  });
});
