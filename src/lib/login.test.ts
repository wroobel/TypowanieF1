import { describe, expect, it } from 'vitest';
import { loginEmail, loginSlug } from './login';

describe('login imieniem', () => {
  it('polskie znaki, wielkość liter i spacje', () => {
    expect(loginSlug('Paweł')).toBe('pawel');
    expect(loginSlug('  ala ')).toBe('ala');
    expect(loginSlug('BARTEK')).toBe('bartek');
    expect(loginSlug('Żaneta Kowalska-Nowak')).toBe('zaneta.kowalska.nowak');
  });
  it('techniczny adres e-mail', () => {
    expect(loginEmail('Paweł')).toBe('pawel@typowanie-f1.example');
    expect(loginEmail('paweł')).toBe(loginEmail('PAWEL'));
  });
});
