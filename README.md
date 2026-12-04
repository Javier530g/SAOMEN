# Saó · Planificador de contenido

Aplicación web para planificar el contenido mensual de redes sociales de los clientes del estudio. Reúne en un solo sitio lo que antes estaba repartido entre el **doc mensual de cada cliente** (Google Docs) y el **calendario de subidas** (Google Calendar).

- **Hoy** (pantalla de inicio): lo pendiente de hoy, mañana, esta semana y la que viene, lo retrasado y lo que falta pedir al cliente. Un toque marca como subido; botones para copiar el copy y abrir los guiones de una grabación. Filtro por persona del equipo.
- **Equipo** (Ajustes): nombres del estudio. Cada cliente tiene quien lo lleva y sus piezas nuevas se le asignan; se puede cambiar por pieza.
- **Calendario**: todos los clientes juntos, cada uno con su color. Muestra reels, historias, carruseles, publicaciones, grabaciones y festivos. Las piezas se pueden arrastrar a otro día.
- **Mes de cada cliente**: el doc mensual convertido en tabla editable (Tipo · Objetivo · Contenido · Copy · Fecha · Estado), con su calendario y una pestaña de **guiones** para el día de grabación. En móvil y tablet se ve compacta, una línea por pieza.
- **Mover** (ficha o tabla): cuando el cliente pide algo que no estaba previsto, la pieza que ocupaba ese día pasa a otro día libre, empuja a las siguientes un hueco (la última va al mes que viene) o pasa al mes que viene sin día. Al añadir algo en un día ocupado, la app avisa y ofrece moverla.
- **Estados** con los colores de siempre: pendiente → grabado → editado (cian) → subido (rosa). Avisos de *información necesaria* (naranja) y *preparación previa* (verde).

Funciona en móvil, tablet y escritorio. Tiene dos modos:

- **Compartido (Firebase)**: el equipo entra con su cuenta de Google y todos ven lo mismo en tiempo real. Ver [Trabajar en equipo](#trabajar-en-equipo-firebase).
- **Local**: si Firebase no está configurado, los datos se guardan solo en el navegador (localStorage).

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

> GitHub Pages gratuito necesita que el repositorio sea **público**. El código no contiene datos de clientes: están en Firebase (protegidos por las reglas) o en el navegador de cada persona.

## Trabajar en equipo (Firebase)

Para que varias personas escriban y vean lo mismo. El plan gratuito de Firebase (Spark) es más que suficiente para un estudio pequeño.

**1. Crear el proyecto** (una vez, con tu cuenta de Google)
1. Entra en <https://console.firebase.google.com> → **Crear un proyecto** (por ejemplo «sao-planificador»). Google Analytics no hace falta.
2. **Compilación → Authentication → Comenzar → Google** → Habilitar → Guardar.
3. En **Authentication → Configuración → Dominios autorizados**, añade `javier530g.github.io` (`localhost` ya viene).
4. **Compilación → Firestore Database → Crear base de datos** → ubicación `europe-southwest1 (Madrid)` → modo **producción**.

**2. Reglas de seguridad**
- En **Firestore → Reglas**, pega el contenido de [firestore.rules](firestore.rules) y pulsa **Publicar**.

**3. Lista de personas con acceso**
- En **Firestore → Datos → Iniciar colección**: ID `config`, documento con ID `acceso`, campo `emails` de tipo **array** con los emails de Google del equipo, **en minúsculas** (uno por elemento).
- Para dar o quitar acceso a alguien, edita esa lista. No hace falta tocar el código.

**4. Conectar la app**
1. **Configuración del proyecto (⚙) → Tus apps → Web (`</>`)** → registra la app (sin Hosting).
2. Copia el objeto `firebaseConfig` y pégalo en [src/datos/firebaseConfig.ts](src/datos/firebaseConfig.ts) en lugar de `null`.
3. Haz commit y push: GitHub Pages publica la nueva versión.

**5. Pasar los datos que ya tenías**
- Si ya habías metido datos en modo local, entra en la app con Google desde ese mismo navegador → **Ajustes → Cuenta → Subirlos a la nube**. También puedes importar una copia `.json`.

La configuración de `firebaseConfig.ts` no es secreta: identifica el proyecto, pero quién puede leer y escribir lo deciden las reglas y la lista de emails.

## Datos y copias de seguridad

- **Con Firebase**: los datos están en la nube y se ven desde cualquier dispositivo. La app guarda además una copia en caché, así que abre al instante y aguanta cortes breves de conexión. Las ediciones se envían al medio segundo de dejar de escribir.
- **En modo local**: los datos se guardan **en este navegador**. Otro navegador u otro dispositivo empieza vacío.
- **Ajustes → Copia de seguridad** exporta e importa todo en un `.json`. Exporta una copia de vez en cuando también con Firebase, por si alguien borra algo por error. La app avisa si la última copia tiene más de 7 días.
- Si dos personas editan **la misma pieza a la vez**, se queda la última versión guardada.
- Por diseño **no se guardan datos sensibles** (teléfonos, emails, DNI, direcciones, datos bancarios). Solo nombre comercial, sector, color, plan, enlaces y notas de trabajo.

## Exportar

- **Google Calendar (.ics)**: desde el Calendario (respeta los filtros) o desde el mes de un cliente. En Google Calendar: *Configuración → Importar y exportar → Importar*. Conviene importarlo en un calendario propio («Saó contenido»). Cada pieza lleva un identificador fijo, así que al reimportar se actualiza en lugar de duplicarse.
- **CSV** para Excel o Google Sheets (separador `;`, con tildes correctas).
- **Imprimir / PDF**: en el mes de un cliente, *Exportar → Imprimir / PDF*, con el formato del doc mensual para enviarlo al cliente.

## Estructura

```
src/
├─ modelo/      tipos.ts (modelo de datos) · catalogo.ts (textos, colores, campos)
├─ datos/       Repositorio.ts (interfaz) · RepositorioLocal.ts (localStorage) · RepositorioFirebase.ts
│               firebaseConfig.ts (configuración del proyecto o null)
│               migraciones.ts (validación/normalización) · semilla.ts · demo.ts
├─ estado/      Acceso (login con Google y elección de repositorio) · DatosProvider (estado global) · Trabajo (mes y ficha abierta) · useAccionesMes
├─ logica/      funciones puras con tests: generar/copiar mes, progreso, filtros, fechas
├─ exportar/    ics.ts · csv.ts · descargar.ts
├─ componentes/ calendario, tabla del mes, guiones, filtros, modal, menú…
├─ pantallas/   Calendario · Clientes · ClienteMes · Planes · Ajustes · FichaPieza · FichaEvento
└─ estilos/     CSS propio, mobile-first, con modo oscuro automático
```

### Capa de datos

Toda la app accede a los datos a través de la interfaz `Repositorio` ([src/datos/Repositorio.ts](src/datos/Repositorio.ts)). Hay dos implementaciones: localStorage y Firestore. En Firestore los datos están en `espacios/sao/{planes,clientes,meses,piezas,eventos}/{id}`, y los ajustes en `espacios/sao/config/ajustes`. [src/estado/Acceso.tsx](src/estado/Acceso.tsx) elige cuál usar; los componentes no saben de dónde vienen los datos.

## Decisiones principales

- **Planes por semana o por mes.** Los planes del estudio son semanales (Presencia 1, Crecimiento 2, Referente 3 contenidos + 2 historias). Un mes tiene 4 o 5 semanas según el calendario: cuenta una semana si su jueves cae en el mes, igual que las semanas ISO. Los contenidos se generan como reel y se pueden cambiar a carrusel o publicación.
- **Generar mes no borra nada.** Completa lo que falta según el plan. Rehacer el mes desde cero es otra opción del menú y pide confirmación.
- **Un solo estado para todos los tipos** (pendiente → grabado → editado → subido), como en el doc. En carruseles y publicaciones se muestra como «Material listo» y «Diseñado». Al marcar *subido* se guarda la fecha real de subida.
- **Feed e historias por separado al mover.** Un día puede tener una publicación del feed (reel, carrusel o publicación) y una historia sin que choquen; «correr» desplaza solo las de su mismo grupo y nunca lo ya subido.
- **Modelo de pieza plano.** Todos los tipos tienen todos los campos y *Ajustes* decide cuáles se ven. Así se puede cambiar una historia a reel sin perder lo escrito.
- **Rutas con `#`** (`/#/clientes`), para que GitHub Pages no dé 404 al recargar.
