import type { Permission } from '@kanimasave/shared';
import { describe, expect, it } from 'vitest';
import { FAQ, normalize } from '../../features/help/faq';
import { ca } from '../i18n/ca';
import { es } from '../i18n/es';
import { helpCa } from '../i18n/help.ca';
import { helpEs } from '../i18n/help.es';
import { TOUR_MODULES, TOUR_STEPS, availableModules, selectTourSteps } from './tour-steps';

const nobody = () => false;
const everyone = () => true;
const only =
  (...perms: Permission[]) =>
  (p: Permission) =>
    perms.includes(p);

describe('tutorial guiado: selección de pasos', () => {
  it('el recorrido completo empieza con la bienvenida y termina en la ayuda', () => {
    const ids = selectTourSteps(everyone).map((s) => s.id);
    expect(ids[0]).toBe('welcome');
    expect(ids.at(-1)).toBe('help');
    expect(ids).toHaveLength(TOUR_STEPS.length);
  });

  it('respeta el orden de las áreas', () => {
    const modules = selectTourSteps(everyone)
      .filter((s) => s.id !== 'help')
      .map((s) => TOUR_MODULES.indexOf(s.module));
    expect(modules).toEqual([...modules].sort((a, b) => a - b));
  });

  it('omite los pasos para los que no hay permiso', () => {
    const ids = selectTourSteps(nobody).map((s) => s.id);
    expect(ids).not.toContain('boardStart');
    expect(ids).not.toContain('dogsAdd');
    expect(ids).not.toContain('management');
    expect(ids).toContain('boardList');
    // Basta con uno de los permisos del paso
    expect(selectTourSteps(only('reports.read')).map((s) => s.id)).toContain('management');
  });

  it('una guía por área no incluye bienvenida ni despedida', () => {
    const ids = selectTourSteps(everyone, 'basics').map((s) => s.id);
    expect(ids).toEqual(['nav', 'center', 'chips', 'user']);
    expect(availableModules(nobody)).not.toContain('management');
    expect(availableModules(everyone)).toEqual([...TOUR_MODULES]);
  });

  it('los ids de paso son únicos', () => {
    const ids = TOUR_STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('tutorial guiado y FAQ: textos', () => {
  const keys = (...cats: Record<string, string>[]) => new Set(cats.flatMap((c) => Object.keys(c)));

  it('cada paso y cada área tienen título y texto en castellano y catalán', () => {
    for (const cat of [keys(es, helpEs), keys(ca, helpCa)]) {
      for (const s of TOUR_STEPS) {
        expect(cat.has(`tour.${s.id}.title`), s.id).toBe(true);
        expect(cat.has(`tour.${s.id}.text`), s.id).toBe(true);
      }
      for (const m of TOUR_MODULES) {
        expect(cat.has(`tour.module.${m}.title`), m).toBe(true);
        expect(cat.has(`tour.module.${m}.text`), m).toBe(true);
      }
    }
  });

  it('cada pregunta frecuente tiene pregunta, respuesta y categoría traducidas', () => {
    for (const cat of [keys(es, helpEs), keys(ca, helpCa)]) {
      for (const f of FAQ) {
        expect(cat.has(`faq.${f.id}.q`), f.id).toBe(true);
        expect(cat.has(`faq.${f.id}.a`), f.id).toBe(true);
        expect(cat.has(`faqCat.${f.cat}`), f.cat).toBe(true);
      }
    }
  });

  it('la búsqueda ignora tildes y mayúsculas', () => {
    expect(normalize('  Medicación ')).toBe('medicacion');
    expect(normalize('PASEO')).toBe('paseo');
  });
});
