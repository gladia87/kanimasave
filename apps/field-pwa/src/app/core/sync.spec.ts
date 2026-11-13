import { describe, expect, it } from 'vitest';
import { nextSeq } from './db';
import { domainCa, domainEs } from '@kanimasave/shared';
import { SYNC_STATUSES } from './sync.service';

describe('cola offline', () => {
  it('la secuencia es estrictamente creciente (orden causal de la cola)', () => {
    const seqs = Array.from({ length: 500 }, () => nextSeq());
    for (let i = 1; i < seqs.length; i++) expect(seqs[i]!).toBeGreaterThan(seqs[i - 1]!);
  });
  it('expone los cinco estados visibles exigidos, en castellano y en catalán', () => {
    const es = SYNC_STATUSES.map((s) => domainEs[`sync.${s}`]);
    expect(es).toEqual([
      'Sin conexión',
      'Pendiente de enviar',
      'Sincronizando',
      'Sincronizado',
      'Requiere intervención',
    ]);
    for (const s of SYNC_STATUSES) expect(domainCa[`sync.${s}`]).toBeTruthy();
  });
});
