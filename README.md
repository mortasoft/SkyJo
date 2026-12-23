# SkyJo Web

Aplicación web del clásico juego de cartas **SkyJo** — multijugador en tiempo real y modo solo contra bots, diseñada con enfoque *mobile-first*, sin registro obligatorio, con música ambiental y efectos de sonido sintetizados (Web Audio API) y soporte bilingüe (`ES` / `EN`).

## Características principales

- **Multijugador online en tiempo real**: salas privadas de **2 a 8 jugadores** con código de 4 caracteres y enlace directo (`/?room=XXXX`), sin necesidad de crear cuenta.
- **Modo solo contra Bots**: configuración rápida antes de empezar para elegir cantidad de bots (`1` a `7`), dificultad (**Casual**, **Táctico** o **Mixto**) y puntaje límite (`50`, `100` o personalizado).
- **Reglas oficiales de SkyJo**:
  - Mazo de **150 cartas**: `5×(-2)`, `10×(-1)`, `15×(0)` y `10×` de cada valor del `1` al `12`.
  - Tablero `3×4` (12 cartas) por jugador y volteo inicial simultáneo de 2 cartas (empieza la suma más alta).
  - En tu turno: tomar del descarte (intercambio obligatorio) o robar del mazo (intercambiar con tu tablero, o descartar y voltear una boca abajo).
  - Eliminación automática de columnas verticales de **3 cartas iguales boca arriba** (también al revelar al final de la ronda).
  - Última ronda cuando un jugador revela todas sus cartas y **penalización `×2`** si quien cerró no tiene el menor puntaje estricto y suma `> 0`.
  - Rebarajado automático del descarte cuando se agota el mazo (conservando la carta superior).
- **UX clara y mobile-first**:
  - Panel de acción contextual paso a paso (`Paso 1 de 2` → `Paso 2 de 2`) con botones explícitos para robar, tomar del descarte o descartar y voltear.
  - Resaltado inteligente de cartas válidas, atenuación de casillas inactivas e indicador visual **`¡3×!`** en verde cuando un intercambio completa una columna positiva.
  - Mini-tableros horizontales de rivales tocables para inspeccionar en grande.
- **Reconexión y control de sala**:
  - Reconexión automática vía `localStorage` tras recargar o perder señal.
  - Banner rápido para el host cuando un jugador humano se desconecta con botones directos para **Ceder a Bot** o **Expulsar**.
  - Transferencia automática de host si abandona la sala.
- **Audio y social**:
  - Música ambiental suave en loop y efectos de sonido táctiles sintetizados con **Web Audio API** (sin archivos externos), con controles independientes para **Música** y **SFX**.
  - Reacciones rápidas con emojis en la mesa (sin chat de texto).
  - Cambio rápido de idioma **Español / Inglés**.

## Arquitectura del monorepo (`pnpm`)

```text
SkyJo/
├── packages/shared   # @skyjo/shared: motor puro de reglas, tipos, bots y tests (Vitest)
├── apps/server       # @skyjo/server: Express + Socket.io autoritativo en memoria
└── apps/web          # @skyjo/web: React 19 + Vite + TypeScript + Tailwind CSS
```

En producción, `@skyjo/server` sirve tanto los WebSockets (Socket.io) como el build estático de `@skyjo/web` como un **servicio único**.

## Requisitos y desarrollo local

- **Node.js** 22+
- **pnpm** (`corepack enable`)

```bash
# Instalar dependencias
pnpm install

# Desarrollo (servidor en :3001 + cliente Vite en :5173 con proxy)
pnpm dev

# Pruebas unitarias del motor y bots
pnpm test

# Verificación de tipos
pnpm typecheck

# Build de producción y arranque local
pnpm build
pnpm start
```

## Variables de entorno

Copia `.env.example` a `.env` si deseas personalizar la configuración:

| Variable | Default | Descripción |
| --- | --- | --- |
| `PORT` | `3001` | Puerto interno del servidor Express / Socket.io |
| `APP_PORT` | `8088` | Puerto adicional en el host para Docker Compose (dev) |
| `CORS_ORIGIN` | *(vacío)* | Origen CORS permitido (vacío permite todos) |

## Docker Compose

### Desarrollo (con hot reload)

```bash
docker compose up --build
```

Disponible en `http://localhost:5173` y `http://localhost:8088` (o el valor de `APP_PORT`).

### Producción (servicio único detrás de Nginx Proxy Manager)

Asegúrate de tener creada la red externa `npm-network`:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

El contenedor escucha internamente en el puerto `3001` con `TRUST_PROXY=true`, conectado a la red `npm-network` y con healthcheck en `GET /api/health`.
