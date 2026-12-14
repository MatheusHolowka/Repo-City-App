import { prHeadline } from './drone-delivery';

describe('prHeadline', () => {
  it('says what changed in the open pull requests', () => {
    expect(prHeadline(3, 4)).toBe('PR aberto');
    expect(prHeadline(3, 6)).toBe('3 PRs abertos');
    expect(prHeadline(4, 3)).toBe('PR concluído');
    expect(prHeadline(6, 3)).toBe('3 PRs concluídos');
    expect(prHeadline(2, 0)).toBe('Todos os PRs concluídos');
  });
});
