# OBSIDIAN OS 3.0

**Release Candidate 1 · Windows x64 · Tauri 2, Rust, React y TypeScript**

OBSIDIAN OS reúne juegos de PC en una interfaz de pantalla completa que se puede manejar con mando. Permite pasar del escritorio a la biblioteca, abrir un juego y volver a la consola cuando termina la partida. Windows conserva su escritorio habitual.

## Funciones

- Biblioteca local con detección de Steam, Riot, Epic Games, Xbox, EA, Ubisoft Connect y Battle.net. También admite accesos manuales a ejecutables.
- Perfiles de usuario con historial de sesiones, tiempo acumulado, favoritos, logros y widgets.
- Hasta cuatro mandos, perfiles de navegación por juego y exportación de asignaciones XUSB.
- Seis temas y editor con vista previa en vivo. Fondos, música y tráileres por juego.
- Superposición con información de la sesión, CPU, RAM y métricas de GPU cuando el controlador las ofrece.
- Capturas, grabación completa y replay de 30 o 120 segundos mediante FFmpeg. El micrófono se activa por separado.
- Diagnóstico local, copias de seguridad en JSON y actualizaciones opcionales con un servidor propio.

## Instalación en Windows

Usa Windows 10 u 11 de 64 bits con Microsoft Edge WebView2 Runtime. El mando es opcional. El instalador de esta versión es NSIS para el usuario actual.

1. Cierra cualquier otra versión de OBSIDIAN OS, también en la bandeja del sistema. Si vas a reinstalar, exporta una copia antes de desinstalar.
2. Ejecuta `OBSIDIAN OS_3.0.0-rc.1_x64-setup.exe` y completa el asistente. La ubicación predeterminada es `%LOCALAPPDATA%\OBSIDIAN OS`.
3. Si el instalador detecta datos anteriores, preguntará **¿Quieres empezar desde cero?**. Con **Sí**, los guarda en carpetas con sufijo `.respaldo-1`, `.respaldo-2` o el siguiente número libre. Con **No**, conserva el perfil activo. Los juegos y sus partidas guardadas se mantienen en ambos casos. Las actualizaciones y las instalaciones automáticas omiten esta pregunta.
4. Abre OBSIDIAN OS, selecciona un perfil y comprueba la biblioteca. Usa **Añadir** si falta un acceso.
5. Revisa **Centro → Ajustes → Diagnóstico**. Las opciones de inicio con Windows y actualización son voluntarias.

Para una prueba limpia, utiliza una cuenta nueva de Windows o una máquina de prueba sin datos de versiones previas. La instalación conserva el identificador `local.obsidian.gaminghub`. Los respaldos se guardan junto a las carpetas `%APPDATA%\local.obsidian.gaminghub` y `%LOCALAPPDATA%\local.obsidian.gaminghub`. Para recuperar el perfil anterior, cierra todas las versiones, aparta las carpetas nuevas y devuelve los nombres originales a las carpetas de respaldo. Las credenciales de Windows, las capturas y el historial de Steam permanecen independientes.

## Herramientas opcionales

Las herramientas externas se distribuyen por separado. La biblioteca funciona sin ellas.

| Archivo | Para qué se usa |
| --- | --- |
| [ffmpeg.exe](https://ffmpeg.org/download.html) | Captura de escritorio con gdigrab, vídeo con libx264 y audio AAC |
| [PresentMon.exe](https://github.com/GameTechDev/PresentMon/releases) | Medición de FPS, tiempo por fotograma y 1 % bajo con la versión de consola x64 |

Si el archivo de consola de PresentMon incluye el número de versión, renómbralo a `PresentMon.exe`. Mantén las DLL de cada distribución si las necesita.

| Entorno | Carpeta para ambos archivos |
| --- | --- |
| Desarrollo | `resources/bin/` desde la raíz del proyecto |
| Instalación predeterminada | `%LOCALAPPDATA%\OBSIDIAN OS\resources\bin\` |
| Instalación personalizada o portátil | `resources\bin\` junto al ejecutable de la aplicación |

También puedes usar el `PATH` de Windows. Reinicia OBSIDIAN OS y pulsa **Comprobar** en Diagnóstico. El instalador incluye únicamente la guía de la carpeta de herramientas, aunque haya binarios en la copia local del repositorio.

## Partidas y controles

| Acción | Entrada |
| --- | --- |
| Acceso rápido | Ctrl + Alt + Espacio o Ctrl + Q durante la partida |
| Superposición | Mayús + Tab o Ctrl + Alt + O durante la partida |
| Acceso con mando compatible | Vista + Menú en Xbox o Share/Create + Options en PlayStation |
| Iniciar o guardar grabación | X de Xbox o □ de PlayStation dentro de Acceso rápido o la superposición |
| Alternar pantalla completa | Alt + Enter |

Para probar la superposición, selecciona ventana sin bordes en el juego. En **Centro → Capturas** puedes elegir el límite de almacenamiento y la duración. El replay empieza a acumular vídeo al activarlo. La captura puede incluir otras ventanas y el sonido de otras aplicaciones de la salida predeterminada de Windows. Revisa las opciones de audio antes de grabar.

### Tiempo e historial

El proceso de Windows registra la hora de inicio y mide la duración del ejecutable abierto. Para Steam, el recuento empieza cuando se confirma que el juego está en ejecución. Abrir el menú sobre una partida activa mantiene el contador. Al finalizar, la aplicación registra la duración y la fecha, actualiza el total por perfil y vuelve a Console. Un lanzamiento fallido no suma tiempo.

En **Logros → Historial de sesiones** puedes revisar las partidas registradas. El total histórico de Steam se reconcilia con el total local para evitar duplicados. Las versiones anteriores solo guardaban el último intervalo y el total. No se reconstruyen partidas antiguas sin fechas disponibles. Si el propio lanzador se interrumpe, el siguiente arranque recupera el último punto guardado, con un intervalo habitual de diez segundos.

### Copias de seguridad

En Windows abre **Centro → Ajustes → Respaldo y actualizaciones**. En el navegador usa **Centro → Ajustes → Respaldo**.

1. Finaliza la partida y pulsa **Exportar copia de seguridad (.json)**. Windows abre un diálogo de guardado. El navegador descarga el archivo.
2. Para restaurar, cierra cualquier grabación o sala activa, pulsa **Importar (.json)**, selecciona la copia y confirma. La interfaz se recarga.
3. Comprueba la biblioteca, las horas, los logros y las preferencias de cada perfil.

El JSON contiene los datos de la biblioteca, accesos manuales, historial de partidas, logros, perfiles y asignaciones de mando, temas, widgets y ajustes. También puede contener rutas personales, notas e historial local. Guárdalo en privado. Importa solo archivos de confianza. El formato es `obsidian/3` y el límite de importación es 32 MiB. El navegador puede tener una cuota local inferior.

Las credenciales protegidas de Steam y los archivos binarios de juegos, partidas guardadas de cada título, multimedia y grabaciones quedan fuera del JSON. Las referencias a archivos conservan sus rutas. Al cambiar de equipo puede hacer falta volver a vincularlos.

Los datos de Windows se encuentran en `%APPDATA%\local.obsidian.gaminghub`. Antes de restaurar, la aplicación guarda `pre-import.json` en esa carpeta. El registro de diagnóstico está en `logs\obsidian.log`. El navegador guarda los datos en su propio almacenamiento local.

## Desarrollo

Se necesitan Node.js con npm, Rust estable y las herramientas de compilación para Windows. Consulta los [requisitos de Tauri 2](https://v2.tauri.app/start/prerequisites/) para configurar C++, el SDK de Windows y WebView2. Ejecuta los comandos desde la raíz del proyecto.

```powershell
npm ci
npm run tauri dev
```

Para revisar la interfaz y las copias JSON en el navegador, usa `npm run dev`. La vista previa carece de acceso al monitor nativo de procesos, los dispositivos de Windows y las funciones de captura.

### Verificación y compilación

```powershell
npx tsc --noEmit
cargo check --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run tauri build
```

Con `ffmpeg.exe` y `ffprobe.exe` en el PATH puedes ejecutar también la prueba de vídeo y audio sintéticos.

```powershell
cargo test --locked --manifest-path src-tauri/Cargo.toml -- --include-ignored
```

El instalador se genera en `src-tauri/target/release/bundle/nsis/` con el directorio de compilación estándar. Si defines `CARGO_TARGET_DIR`, Cargo usa esa ruta en su lugar. Mantén los dos archivos de bloqueo de dependencias en Git. Adjunta el instalador a una versión de GitHub por separado.

## Problemas conocidos

- Algunos lanzadores intermedios, títulos protegidos e instalaciones personalizadas pueden impedir la detección o limitar la precisión del tiempo medido.
- Windows puede bloquear la captura de métricas de PresentMon por falta de permisos. Revisa el grupo **Performance Log Users** con el administrador del equipo. [Requisitos de PresentMon](https://github.com/GameTechDev/PresentMon#readme).
- La batería y los botones especiales dependen del controlador de Windows. El JSON XUSB requiere un adaptador compatible para emitir entradas virtuales en un juego.
- La pantalla completa exclusiva y los atajos reservados por otras aplicaciones pueden interferir con la superposición.
- Esta RC se entrega sin firma de distribución de Windows. Las actualizaciones están desactivadas por defecto. Para probarlas se requiere un manifiesto HTTPS propio, una clave pública y una actualización firmada. [Actualizador de Tauri](https://v2.tauri.app/plugin/updater/).

Consulta la [lista de pruebas reales](TESTING_CHECKLIST.md) antes de publicar la versión estable.
