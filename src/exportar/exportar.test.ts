import { describe, expect, it } from 'vitest';
import type { Cliente } from '../modelo/tipos';
import { nuevaPieza } from '../logica/piezas';
import { escaparTexto, generarIcs, plegarLinea } from './ics';
import { celdaCsv, generarCsv, generarCsvTiempo } from './csv';
import { crearCopiaSeguridad, leerCopiaSeguridad } from '../datos/migraciones';
import { datosIniciales } from '../datos/semilla';
import { RepositorioLocal, almacenEnMemoria } from '../datos/RepositorioLocal';
import { nombreArchivo } from './descargar';

const cliente: Cliente = {
  id: 'c1',
  nombreComercial: 'Joyería Mabel',
  sector: 'Joyería',
  color: '#9c4dcc',
  planId: 'plan-presencia',
  responsable: null,
  activo: true,
  notas: '',
  creadoEn: '2026-12-01T10:00:00.000Z',
};
const clientes = new Map([[cliente.id, cliente]]);

describe('ICS', () => {
  it('escapa caracteres especiales', () => {
    expect(escaparTexto('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });

  it('pliega líneas largas sin partir caracteres UTF-8', () => {
    const larga = 'SUMMARY:' + 'ñ'.repeat(100);
    const plegada = plegarLinea(larga);
    for (const l of plegada.split('\r\n')) {
      expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    }
    expect(plegada.replace(/\r\n /g, '')).toBe(larga);
  });

  it('día completo y con hora', () => {
    const ics = generarIcs(
      [
        nuevaPieza({ id: 'p1', clienteId: 'c1', mes: '2026-12', tipo: 'reel', fecha: '2026-12-31', titulo: 'Fin de año' }),
        nuevaPieza({ id: 'p2', clienteId: 'c1', mes: '2026-12', tipo: 'historia', fecha: '2026-12-04', hora: '23:45' }),
        nuevaPieza({ id: 'p3', clienteId: 'c1', mes: '2026-12', tipo: 'post', fecha: null }),
      ],
      [{ id: 'e1', clienteId: 'c1', tipo: 'grabacion', titulo: 'Grabar montaje', fecha: '2026-12-06', hora: null, hecho: false, grabadas: [], responsable: null, notas: '' }],
      clientes,
    );
    expect(ics).toContain('UID:p1@saomen');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101');
    expect(ics).toContain('SUMMARY:REEL · Fin de año — Joyería Mabel');
    expect(ics).toContain('DTSTART;TZID=Europe/Madrid:20261204T234500');
    expect(ics).toContain('DTEND;TZID=Europe/Madrid:20261205T001500');
    expect(ics).not.toContain('p3@saomen'); // sin fecha no se exporta
    expect(ics).toContain('SUMMARY:GRABACIÓN · Grabar montaje — Joyería Mabel');
    expect(ics.split('\r\n').filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3);
  });
});

describe('CSV', () => {
  it('entrecomilla cuando hace falta', () => {
    expect(celdaCsv('hola')).toBe('hola');
    expect(celdaCsv('a;b')).toBe('"a;b"');
    expect(celdaCsv('dice "hola"')).toBe('"dice ""hola"""');
    expect(celdaCsv('línea\notra')).toBe('"línea\notra"');
    expect(celdaCsv(true)).toBe('Sí');
  });

  it('genera cabecera y filas con BOM', () => {
    const csv = generarCsv([nuevaPieza({ clienteId: 'c1', mes: '2026-12', tipo: 'reel', titulo: 'Escaparate' })], clientes);
    expect(csv.startsWith('﻿Cliente;Mes;Fecha')).toBe(true);
    expect(csv).toContain('Joyería Mabel;2026-12;;;Reel;Escaparate;Pendiente');
  });

  it('tiempo apuntado, en orden y con las horas con coma', () => {
    const t = { clienteId: 'w1', proyectoId: null, packId: 'k1', persona: null, creadoEn: '' };
    const csv = generarCsvTiempo(
      [
        { ...t, id: 'b', fecha: '2026-12-09', minutos: 90, descripcion: 'Cambiar fotos; y el menú' },
        { ...t, id: 'a', fecha: '2026-12-02', minutos: 20, descripcion: 'Texto' },
      ],
      { cliente: () => 'Mabel', proyecto: () => '', pack: (id) => (id ? 'Pack 10 h' : ''), persona: () => 'Javier' },
    );
    const filas = csv.slice(1).trim().split('\r\n');
    expect(filas[0]).toBe('Fecha;Cliente;Proyecto;Pack de horas;Minutos;Horas;Quién;Qué se ha hecho');
    expect(filas[1]).toBe('2026-12-02;Mabel;;Pack 10 h;20;0,33;Javier;Texto');
    expect(filas[2]).toBe('2026-12-09;Mabel;;Pack 10 h;90;1,5;Javier;"Cambiar fotos; y el menú"');
  });
});

describe('copia de seguridad', () => {
  it('ida y vuelta conserva los datos', () => {
    const datos = datosIniciales();
    datos.clientes.push(cliente);
    datos.piezas.push(nuevaPieza({ clienteId: 'c1', mes: '2026-12', tipo: 'reel', guion: 'Gancho' }));
    const texto = JSON.stringify(crearCopiaSeguridad(datos));
    const leidos = leerCopiaSeguridad(texto);
    expect(leidos.clientes).toEqual(datos.clientes);
    expect(leidos.piezas).toEqual(datos.piezas);
    expect(leidos.planes).toHaveLength(3);
  });

  it('rechaza archivos que no son copias', () => {
    expect(() => leerCopiaSeguridad('no es json')).toThrow('JSON');
    expect(() => leerCopiaSeguridad('{"a":1}')).toThrow('copia de seguridad');
  });

  it('el repositorio local guarda y recupera', async () => {
    const repo = new RepositorioLocal(almacenEnMemoria());
    expect((await repo.cargarTodo()).planes).toHaveLength(3);
    await repo.clientes.guardar(cliente);
    await repo.clientes.guardar({ ...cliente, nombreComercial: 'Mabel' });
    const todo = await repo.cargarTodo();
    expect(todo.clientes).toHaveLength(1);
    expect(todo.clientes[0].nombreComercial).toBe('Mabel');
    await repo.clientes.eliminar('c1');
    expect(await repo.clientes.listar()).toHaveLength(0);
  });
});

describe('nombre de archivo', () => {
  it('quita tildes y espacios', () => {
    expect(nombreArchivo('Joyería Mabel-2026-12')).toBe('joyeria-mabel-2026-12');
  });
});
