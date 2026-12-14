import { inkOn, languageIcon, luminance, readableBackground } from './language-badge';

describe('language badge', () => {
  it('finds the logo of GitHub language names, case-insensitively', () => {
    expect(languageIcon('TypeScript')?.slug).toBe('typescript');
    expect(languageIcon('c++')?.slug).toBe('cplusplus');
    expect(languageIcon('Jupyter Notebook')?.slug).toBe('jupyter');
    expect(languageIcon('Java')?.slug).toBe('openjdk');
  });

  it('has no logo for an unknown or missing language', () => {
    expect(languageIcon('Brainfuck')).toBeNull();
    expect(languageIcon(null)).toBeNull();
  });

  it('measures luminance as WCAG does', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1);
    expect(luminance('#000000')).toBeCloseTo(0);
  });

  it('picks the ink that reaches 4.5:1 on the badge color', () => {
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    for (const background of ['#F7DF1E', '#3178C6', '#000000', '#777777', '#4FC08D', '#FF3E00']) {
      const readable = readableBackground(background);
      expect(contrast(readable, inkOn(readable))).toBeGreaterThanOrEqual(4.5);
    }
    expect(inkOn('#F7DF1E')).toBe('#111111');
    expect(inkOn('#3178C6')).toBe('#ffffff');
  });

  it('keeps brand colors that already pass, and darkens the ones that do not', () => {
    expect(readableBackground('#F7DF1E')).toBe('#F7DF1E');
    expect(readableBackground('#3178C6')).toBe('#3178C6');
    expect(readableBackground('#777777')).not.toBe('#777777');
  });
});
