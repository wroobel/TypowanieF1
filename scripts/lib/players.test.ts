import { describe, expect, it } from 'vitest';
import { parsePlayers } from '../create-users';

describe('lista graczy', () => {
  it('imiona i rola admina', () => {
    expect(parsePlayers('Ala, Bartek ,Paweł:admin')).toEqual([
      { name: 'Ala', admin: false },
      { name: 'Bartek', admin: false },
      { name: 'Paweł', admin: true },
    ]);
    expect(parsePlayers(' , X:Admin')).toEqual([{ name: 'X', admin: true }]);
  });
});
