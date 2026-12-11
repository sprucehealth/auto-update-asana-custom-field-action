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
