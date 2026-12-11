import { getAsanaTaskGIDsFromText } from './getAsanaTaskGIDsFromText';
import { stripIgnoredSections } from './stripIgnoredSections';

const link = (gid: string): string => `https://app.asana.com/0/1200/${gid}`;
const taskLink = (gid: string): string => `https://app.asana.com/1/2/project/3/task/${gid}`;

describe('stripIgnoredSections', () => {
  it('leaves bodies without ignored sections unchanged', () => {
    const body = `## Author's Notes\n${link('111')}\n\nbare ${link('222')}`;
    expect(stripIgnoredSections(body)).toBe(body);
  });

  it('drops a section up to the next heading of any level', () => {
    const body = `## Before Merge\n- [ ] ${link('1')}\n### Details\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(`### Details\n${link('2')}`);
  });

  it.each([
    '# Before Merge',
    '###### After Merge',
    '## REVIEWER NOTES',
    '## Before Merge:',
    '## after merge  ',
    '## Reviewer Notes ##',
  ])('recognises heading %s', (heading) => {
    expect(stripIgnoredSections(`${heading}\n${link('1')}\ntext`)).toBe('');
  });

  it('does not treat similar headings as ignored', () => {
    const body = `## Before Merge Checklist\n${link('1')}\n## Notes\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(body);
  });

  it('ends a section at a horizontal rule and keeps what follows', () => {
    const body = `## Before Merge\n\n- [ ] ${link('1')}\n\n---\n\nafter ${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(`---\n\nafter ${link('2')}`);
  });

  it('ignores headings and rules inside fenced code and HTML comments', () => {
    const body = [
      '## Before Merge',
      '```',
      '## Not a heading',
      '---',
      '```',
      '<!--',
      '## Also not a heading',
      '-->',
      link('1'),
      '## Done',
      link('2'),
    ].join('\n');
    expect(stripIgnoredSections(body)).toBe(`## Done\n${link('2')}`);
  });

  it('does not start a section from a heading inside a comment or fence', () => {
    const body = `<!--\n## Before Merge\n-->\n${link('1')}\n\`\`\`\n## After Merge\n\`\`\`\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(body);
  });

  it('starts a section at a Setext heading', () => {
    const body = `Before Merge\n============\n\n${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(`## Other\n\n${link('2')}`);
  });

  it('ends a section at a Setext heading', () => {
    const body = `## Before Merge\n\n${link('1')}\n\nOther\n-----\n\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(`Other\n-----\n\n${link('2')}`);
  });

  it('does not open a comment for <!-- inside inline code', () => {
    const body = `## Before Merge\n\nuse \`<!--\` here ${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(`## Other\n\n${link('2')}`);
  });

  it('does not open a fence for inline triple backticks', () => {
    const body = `## Before Merge\n\n\`\`\`x\`\`\` ${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(`## Other\n\n${link('2')}`);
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
    expect(stripIgnoredSections(body)).toBe(`## Other\n\n${link('2')}`);
  });

  it('matches the visible text of a linked heading and drops the heading line', () => {
    const body = `## [Reviewer Notes](https://example.com)\n\n${link('1')}\n\n## Other\n\n${link('2')}`;
    expect(stripIgnoredSections(body)).toBe(`## Other\n\n${link('2')}`);
  });

  it('handles CRLF line endings and multiple sections', () => {
    const body = `## Author's Notes\r\n${link('1')}\r\n## Before Merge\r\n${link('2')}\r\n## After Merge\r\n${link('3')}\r\n## Other\r\n${link('4')}`;
    expect(stripIgnoredSections(body)).toBe(
      `## Author's Notes\n${link('1')}\n## Other\n${link('4')}`
    );
  });
});

describe('getAsanaTaskGIDsFromText', () => {
  it('ignores task links in Before Merge but keeps the rest', () => {
    const body = [
      `## Author's Notes`,
      `Implements ${taskLink('100')}`,
      '',
      '## Before Merge',
      `- [ ] Validate ${taskLink('200')}`,
      `- [ ] Design QA ${link('300')}`,
      '',
      '## Reviewer Notes',
      link('400'),
      '',
      '---',
      `bare ${link('500')}`,
    ].join('\n');
    expect(getAsanaTaskGIDsFromText(body)).toEqual(['100', '500']);
  });

  it('still finds links in a body with no sections', () => {
    expect(getAsanaTaskGIDsFromText(`${taskLink('7')}\n${taskLink('7')}`)).toEqual(['7']);
  });
});
