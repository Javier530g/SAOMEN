# Saó · Planificador de contenido

Aplicación web para planificar el contenido mensual de redes sociales de los clientes del estudio. Reúne en un solo sitio lo que antes estaba repartido entre el **doc mensual de cada cliente** (Google Docs) y el **calendario de subidas** (Google Calendar).

- **Calendario**: todos los clientes juntos, cada uno con su color. Muestra reels, historias, carruseles, publicaciones, grabaciones y festivos. Las piezas se pueden arrastrar a otro día.
- **Mes de cada cliente**: el doc mensual convertido en tabla editable (Tipo · Objetivo · Contenido · Copy · Fecha · Estado), con su calendario y una pestaña de **guiones** para el día de grabación.
- **Estados** con los colores de siempre: pendiente → grabado → editado (cian) → subido (rosa). Avisos de *información necesaria* (naranja) y *preparación previa* (verde).

Funciona en móvil, tablet y escritorio. Los datos se guardan en el navegador (localStorage), sin servidor.

---

## Ejecutar en local

Requisitos: [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install      # solo la primera vez
npm run dev      # abre http://localhost:5173
```

Otros comandos:

| Comando             | Qué hace                                            |
| ------------------- | --------------------------------------------------- |
| `npm test`          | Ejecuta los tests de la lógica (Vitest)             |
| `npm run build`     | Comprueba tipos y genera la versión final en `dist/` |
| `npm run preview`   | Sirve `dist/` para probar la versión final          |

Para probar sin datos reales: en la pantalla Calendario vacía, pulsa **«Probar con datos de ejemplo»**. Después se borran desde *Ajustes → Borrar todos los datos*.

## Desplegar en GitHub Pages

El despliegue es automático con GitHub Actions ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)): cada `push` a `main` ejecuta los tests, construye la app y la publica.

1. Crea un repositorio en GitHub llamado **`SAOMEN`** (las mayúsculas importan). Si eliges otro nombre, cambia `NOMBRE_REPOSITORIO` en [vite.config.ts](vite.config.ts).
2. Sube el código:
   ```bash
   git remote add origin https://github.com/<tu-usuario>/SAOMEN.git
   git push -u origin main
   ```
3. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Espera a que termine la acción (pestaña *Actions*). La app quedará en `https://<tu-usuario>.github.io/SAOMEN/`.

> GitHub Pages gratuito necesita que el repositorio sea **público**. El código no contiene datos de clientes: los datos viven solo en el navegador de cada persona.

## Datos y copias de seguridad

- Los datos se guardan **en este navegador**. Otro navegador u otro dispositivo empieza vacío.
- **Ajustes → Copia de seguridad** exporta e importa todo en un `.json`. Sirve como copia y también para pasar los datos a otro ordenador o al móvil. La app avisa si la última copia tiene más de 7 días.
- Por diseño **no se guardan datos sensibles** (teléfonos, emails, DNI, direcciones, datos bancarios). Solo nombre comercial, sector, color, plan, enlaces y notas de trabajo.

## Exportar

- **Google Calendar (.ics)**: desde el Calendario (respeta los filtros) o desde el mes de un cliente. En Google Calendar: *Configuración → Importar y exportar → Importar*. Conviene importarlo en un calendario propio («Saó contenido»). Cada pieza lleva un identificador fijo, así que al reimportar se actualiza en lugar de duplicarse.
- **CSV** para Excel o Google Sheets (separador `;`, con tildes correctas).
- **Imprimir / PDF**: en el mes de un cliente, *Exportar → Imprimir / PDF*, con el formato del doc mensual para enviarlo al cliente.

## Estructura

```
src/
├─ modelo/      tipos.ts (modelo de datos) · catalogo.ts (textos, colores, campos)
├─ datos/       Repositorio.ts (interfaz) · RepositorioLocal.ts (localStorage)
│               migraciones.ts (validación/normalización) · semilla.ts · demo.ts
├─ estado/      DatosProvider (estado global) · Trabajo (mes y ficha abierta) · useAccionesMes
├─ logica/      funciones puras con tests: generar/copiar mes, progreso, filtros, fechas
├─ exportar/    ics.ts · csv.ts · descargar.ts
├─ componentes/ calendario, tabla del mes, guiones, filtros, modal, menú…
├─ pantallas/   Calendario · Clientes · ClienteMes · Planes · Ajustes · FichaPieza · FichaEvento
└─ estilos/     CSS propio, mobile-first, con modo oscuro automático
```

### Pasar a Firebase más adelante

Toda la app accede a los datos a través de la interfaz `Repositorio` ([src/datos/Repositorio.ts](src/datos/Repositorio.ts)). Para usar Firebase:

1. Crear `RepositorioFirebase` que implemente esa interfaz (una colección de Firestore por cada colección: planes, clientes, meses, piezas, eventos).
2. Implementar `suscribir()` con `onSnapshot` para ver en directo los cambios de otras personas.
3. Cambiar una línea en [src/datos/index.ts](src/datos/index.ts).

Los componentes no cambian.

## Decisiones principales

- **Planes por semana o por mes.** Los planes del estudio son semanales (Presencia 1, Crecimiento 2, Referente 3 contenidos + 2 historias). Un mes tiene 4 o 5 semanas según el calendario: cuenta una semana si su jueves cae en el mes, igual que las semanas ISO. Los contenidos se generan como reel y se pueden cambiar a carrusel o publicación.
- **Generar mes no borra nada.** Completa lo que falta según el plan. Rehacer el mes desde cero es otra opción del menú y pide confirmación.
- **Un solo estado para todos los tipos** (pendiente → grabado → editado → subido), como en el doc. En carruseles y publicaciones se muestra como «Material listo» y «Diseñado». Al marcar *subido* se guarda la fecha real de subida.
- **Modelo de pieza plano.** Todos los tipos tienen todos los campos y *Ajustes* decide cuáles se ven. Así se puede cambiar una historia a reel sin perder lo escrito.
- **Rutas con `#`** (`/#/clientes`), para que GitHub Pages no dé 404 al recargar.
