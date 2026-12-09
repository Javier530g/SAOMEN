import { describe, expect, it } from 'vitest';
import { dominio, enlacesDe, partirEnlaces } from './enlaces';

describe('partirEnlaces', () => {
  it('deja el texto sin enlaces tal cual', () => {
    expect(partirEnlaces('Hola, sin nada')).toEqual([{ texto: 'Hola, sin nada' }]);
    expect(partirEnlaces('')).toEqual([]);
  });

  it('separa los enlaces del texto', () => {
    expect(partirEnlaces('Mira https://drive.google.com/x y dime')).toEqual([
      { texto: 'Mira ' },
      { texto: 'https://drive.google.com/x', url: 'https://drive.google.com/x' },
      { texto: ' y dime' },
    ]);
  });

  it('no se queda la puntuación del final', () => {
    expect(enlacesDe('Está aquí: https://sao.es/plan.')).toEqual(['https://sao.es/plan']);
    expect(enlacesDe('(https://sao.es/plan)')).toEqual(['https://sao.es/plan']);
    expect(enlacesDe('«https://sao.es»,')).toEqual(['https://sao.es']);
  });

  it('respeta los paréntesis que son del enlace', () => {
    expect(enlacesDe('https://es.wikipedia.org/wiki/Foo_(bar)')).toEqual(['https://es.wikipedia.org/wiki/Foo_(bar)']);
  });

  it('«www.» abre con https', () => {
    expect(partirEnlaces('www.sao.es')).toEqual([{ texto: 'www.sao.es', url: 'https://www.sao.es' }]);
    expect(enlacesDe('solo www. y ya')).toEqual([]);
  });

  it('no da por enlace otra cosa que http/https', () => {
    expect(enlacesDe('javascript:alert(1) ftp://x.com')).toEqual([]);
  });

  it('respeta los saltos de línea y no repite', () => {
    const t = partirEnlaces('a\nhttps://x.com\nb https://x.com');
    expect(t.map((x) => x.texto).join('')).toBe('a\nhttps://x.com\nb https://x.com');
    expect(enlacesDe('a\nhttps://x.com\nb https://x.com')).toEqual(['https://x.com']);
  });
});

describe('dominio', () => {
  it('quita el www.', () => {
    expect(dominio('https://www.instagram.com/p/1')).toBe('instagram.com');
    expect(dominio('https://drive.google.com/x')).toBe('drive.google.com');
  });
});
