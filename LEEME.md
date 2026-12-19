# Panel "Casa" para Home Assistant

## Arrancar (en PowerShell, dentro de la carpeta HASS)

```powershell
npm install
```
Descarga las librerías (solo la primera vez o si cambia package.json).

```powershell
Copy-Item .env.example .env
```
Crea tu archivo de credenciales. Ábrelo con el Bloc de notas y pon tu URL y tu token.
Si lo dejas con los valores de ejemplo, arranca en **modo demo** (entidades falsas).
También puedes poner la URL y el token desde el propio panel: rueda de abajo a la derecha → Ajustes.

```powershell
npm run dev
```
Arranca el panel. Abre http://localhost:5173 (o, desde el móvil, la dirección "Network" que aparece).
Para pararlo: `Ctrl + C`.

## Qué hace cada archivo

| Archivo | Para qué sirve |
|---|---|
| `src/dashboard/model.ts` | Decide qué tarjetas salen y en qué zona, a partir de las áreas de HA. |
| `src/dashboard/layout.ts` | Tus cambios del modo editar (nombre, color, icono, tamaño, orden), guardados en el navegador. |
| `src/ha/store.ts` | Conexión con HA (home-assistant-js-websocket), áreas y estados. |
| `src/ha/icons.ts` | Iconos "mdi:..." de HA convertidos en dibujo. |
| `src/components/Summaries.tsx` | Burbujas de resumen de arriba (Luces, Seguridad…). |
| `src/components/EditSheet.tsx`, `AddSheet.tsx`, `SettingsSheet.tsx` | Hojas de editar, añadir y ajustes. |
| `src/ha/actions.ts` | Órdenes a HA: encender, brillo, color, abrir/cerrar garaje. |
| `src/ha/format.ts` | Textos tipo Casa ("Abierta", "Actualizando…"), colores y "Hace X minutos". |
| `src/ha/demo.ts` | Simulador para el modo demo. |
| `src/ui/geometry.ts` | Medidas fijas (tarjeta, pastilla, radios) y cuentas de la transformación. |
| `src/components/Tile.tsx` | La tarjeta. |
| `src/components/DetailOverlay.tsx` | La transformación tarjeta -> control y vuelta. |
| `src/components/LightSwatches.tsx` | Círculos de color de la luz. |
| `src/components/Dashboard.tsx` | Cabecera, secciones y botón inferior (cambia el fondo HA/blanco). |
| `src/styles.css`, `src/editing.css` | Tema (colores de HA) y estilos. |
| `src/App.tsx`, `src/main.tsx` | Unen todo y arrancan la app. |

El código anterior de DeepSeek está guardado en `_old_deepseek/` por si quieres consultarlo; se puede borrar.

## Aviso sobre el token

El token de larga duración va dentro de la página: cualquiera que abra el panel
en tu red podría sacarlo con las herramientas del navegador. Vale para uso en casa.
Para algo expuesto a internet, hay que cambiar al inicio de sesión OAuth de la propia
librería (`getAuth`), que pide usuario y contraseña de HA en vez de guardar un token.
