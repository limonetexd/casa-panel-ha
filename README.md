# Panel "Casa" para Home Assistant

Un panel web para [Home Assistant](https://www.home-assistant.io/) que se ve y se usa como la app **Casa** de Apple, para tener la misma experiencia en iPhone, Android y el ordenador.

Lo hice con ayuda de Claude para mi propia casa: Home Assistant corre en un Intel NUC con Proxmox, junto a Homebridge y Jellyfin.

## Qué hace

- Agrupa los dispositivos por estancias, a partir de las áreas de Home Assistant.
- Burbujas de resumen arriba (luces, seguridad…), como en Casa.
- Control de luces (brillo y color), garaje y cámaras.
- Modo editar: cambiar nombre, color, icono, tamaño y orden de cada tarjeta.
- Modo demo con dispositivos simulados si no hay Home Assistant conectado.
- Se puede compilar una versión que vive dentro de Home Assistant y usa tu sesión, sin guardar ningún token.

## Cómo arrancarlo

```bash
npm install
cp .env.example .env   # pon tu URL y tu token de Home Assistant
npm run dev            # http://localhost:5173
```

Para meterlo dentro de Home Assistant:

```bash
npm run build:ha       # copia dist-ha/ a la carpeta www/ de Home Assistant
```

Más detalles en [LEEME.md](LEEME.md).

## Hecho con

React, TypeScript, Vite, `home-assistant-js-websocket` y Material Design Icons.

## Licencia

MIT. Mira el archivo `LICENSE`.
