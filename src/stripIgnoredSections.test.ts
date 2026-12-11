import { getAsanaTaskGIDsFromText } from './getAsanaTaskGIDsFromText';
import { stripIgnoredSections } from './stripIgnoredSections';

const link = (gid: string): string => `https://app.asana.com/0/1200/${gid}`;
const taskLink = (gid: string): string => `https://app.asana.com/1/2/project/3/task/${gid}`;

// Task IDs that survive stripping, in the order they appear.
const gidsAfter = (body: string): string[] => getAsanaTaskGIDsFromText(stripIgnoredSections(body));

describe('stripIgnoredSections', () => {
  it('leaves bodies without ignored sections unchanged', () => {
    const body = `## Author's Notes\n${link('111')}\n\nbare ${link('222')}`;
    expect(stripIgnoredSections(body)).toBe(body);
  });

  it('drops list items in a section up to the next heading of any level', () => {
    const body = `## Before Merge\n\n- [ ] ${link('1')}\n\n### Details\n\n${link('2')}`;
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it.each([
    '# Before Merge',
    '###### After Merge',
    '## REVIEWER NOTES',
    '## Before Merge:',
    '## after merge  ',
    '## Reviewer Notes ##',
  ])('recognises heading %s', (heading) => {
    expect(gidsAfter(`${heading}\n\n- ${link('1')}\n`)).toEqual([]);
  });

  it('does not treat similar headings as ignored', () => {
    const body = `## Before Merge Checklist\n\n- ${link('1')}\n\n## Notes\n\n- ${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(body);
  });

  it('keeps a bare link after the checklist with no heading between', () => {
    const body = `## Before Merge\n\n- [ ] Validate ${link('1')}\n- [ ] Design QA ${link('2')}\n\n${link('3')}\n`;
    expect(gidsAfter(body)).toEqual(['3']);
  });

  it('drops a link inside a list item', () => {
    expect(gidsAfter(`## Before Merge\n\n- [ ] ${link('1')}\n`)).toEqual([]);
  });

  it('drops links in nested lists and continuation lines', () => {
    const body = [
      '## Before Merge',
      '',
      '- [ ] Validate',
      `  - [ ] ${link('1')}`,
      `    - ${link('2')}`,
      '- [ ] wrapped item',
      `  continues here ${link('3')}`,
    ].join('\n');
    expect(gidsAfter(body)).toEqual([]);
  });

  it('ends a section at a horizontal rule and keeps what follows', () => {
    const body = `## Before Merge\n\n- [ ] ${link('1')}\n\n---\n\nafter ${link('2')}`;
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('starts a section at a Setext heading', () => {
    const body = `Before Merge\n============\n\n- ${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('ends a section at a Setext heading', () => {
    const body = `## Before Merge\n\n- ${link('1')}\n\nOther\n-----\n\n${link('2')}`;
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('does not end a section at a heading inside a fence or comment', () => {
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
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('does not start a section from a heading inside a comment or fence', () => {
    const body = `<!--\n## Before Merge\n-->\n\n- ${link('1')}\n\n\`\`\`\n## After Merge\n\`\`\`\n\n- ${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(body);
  });

  it('does not open a comment for <!-- inside inline code', () => {
    const body = `## Before Merge\n\n- use \`<!--\` here ${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('does not open a fence for inline triple backticks', () => {
    const body = `## Before Merge\n\n- \`\`\`x\`\`\` ${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('ignores a heading inside a fence in a list item', () => {
    const body = [
      '## Before Merge',
      '',
      '- step',
      '  ```',
      '  ## Example',
      '  ```',
      `- ${link('1')}`,
      '',
      '## Other',
      '',
      link('2'),
    ].join('\n');
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('matches the visible text of a linked heading and drops the heading line', () => {
    const body = `## [Reviewer Notes](${link('9')})\n\n- ${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(gidsAfter(body)).toEqual(['2']);
  });

  it('handles CRLF line endings and multiple sections', () => {
    const body = `## Author's Notes\r\n\r\n${link('1')}\r\n\r\n## Before Merge\r\n\r\n- ${link('2')}\r\n\r\n## After Merge\r\n\r\n- ${link('3')}\r\n\r\n## Other\r\n\r\n${link('4')}`;
    expect(gidsAfter(body)).toEqual(['1', '4']);
  });
});

describe('getAsanaTaskGIDsFromText', () => {
  it('ignores task links in list items under Before Merge but keeps the rest', () => {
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
    expect(getAsanaTaskGIDsFromText(body)).toEqual(['100', '500']);
  });

  it('still finds links in a body with no sections', () => {
    expect(getAsanaTaskGIDsFromText(`${taskLink('7')}\n${taskLink('7')}`)).toEqual(['7']);
  });
});
