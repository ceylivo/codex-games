# NYXVELO — Night Circuit Racing

**OWN THE NIGHT. RULE THE LINE.**  
**BUILT FOR THE THRILL.**  
*A Ceylivo Games production.*

NYXVELO (pronounced **NIKS-veh-loh**) is an independent premium 3D night-circuit racing experience. NYX represents the night; VELO represents velocity, movement and speed.

## Game experience

- Three.js night circuit with locally generated asphalt grain, reusable city silhouettes, illuminated window grids, road barriers, skyline, fog and track lighting.
- Three original vehicle classes — sports, muscle and hyper — with sculpted procedural shells, detailed wheel/rim assemblies and per-class acceleration, steering, grip and drag tuning.
- Rapier 3D chassis simulation with wheel raycasts, spring/damping suspension, lateral tire retention, speed-sensitive steering and track-side collisions.
- Quick Race with four AI rivals, checkpoints, lap progression, standings and race results.
- Time Trial with lap timing and personal-best persistence.
- Free Drive for open-circuit exploration.
- Unified keyboard, multi-pointer touch and standard browser gamepad input with a positive-left steering convention.
- Three camera views, speed/RPM/gear/lap/position/timer/nitro HUD and countdown.
- Garage, vehicle selection, settings, driver statistics, pause and results.
- Layered local Web Audio engine harmonics, filtered tire-drift noise and interface/gear feedback.
- Validated LocalStorage player profile and offline cache after first load.
- Installable PWA metadata and static Cloudflare Pages deployment.

## Brand identity

The NYXVELO identity includes primary, secondary, stacked, symbol, monochrome, white and black SVG logos; SVG app/favicons; background artwork; 1200 × 630 SVG social sharing artwork; central CSS tokens and documented usage rules.

Official descriptor: **NIGHT CIRCUIT RACING**  
Primary tagline: **OWN THE NIGHT. RULE THE LINE.**  
Secondary tagline: **BUILT FOR THE THRILL.**  
Production credit: **A CEYLIVO GAMES PRODUCTION**

See docs/BRAND_GUIDELINES.md and the three-route vector comparison in docs/NYXVELO_LOGO_CONCEPTS.html.

## Screenshots

Screenshots will be added after the branded build is captured in desktop and mobile browsers.

## Development

Requirements: Node.js 20.19+ (or 22.12+).

- Install: npm install
- Start dev server: npm run dev
- Brand and preloader regression checks: npm run verify:brand
- Steering-direction tests: npm run test:gameplay
- Game-system contract checks: npm run verify:game
- Optional live performance monitor: append ?debug=1 to the local URL (FPS, frame time, draw calls, triangles and render tier).
- Type-check: npm run typecheck
- Production build: npm run build
- Preview build: npm run preview

Production output is dist/.

## Controls

| Action | Keyboard | Touch |
|---|---|---|
| Accelerate | W / Arrow Up | GO |
| Brake / reverse | S / Arrow Down | BRAKE |
| Steer | A / D or Arrow keys | Left / Right |
| Handbrake | Space | HB |
| Nitro | Shift | N₂O |
| Change camera | C | CAM |
| Pause / resume | Escape | Pause |

A standard gamepad is supported where the browser provides the Gamepad API.

## Cloudflare Pages

Connect the GitHub repository and configure:

- Framework preset: **Vite**
- Production branch: **main**
- Build command: npm run build
- Build output directory: dist
- Node.js version: 22

No backend, database, Worker runtime, paid APIs or external asset service is required. The service worker uses a versioned NYXVELO asset shell and replaces older cached application shells on activation.

## Architecture

- src/game.ts: Three.js renderer, circuit/city construction, Rapier world, vehicle simulation, AI, chase camera and race state.
- src/input.ts: keyboard, pointer/touch and gamepad input.
- src/ui.ts: menus, garage, settings, statistics, HUD and results.
- src/brand.css: central identity tokens, typography and branded interface layer.
- src/storage.ts: validated versioned LocalStorage profile. The existing save key and data schema are preserved.
- src/audio.ts: Web Audio engine and effects.
- src/main.ts: static startup preloader, staged initialization, lazy 3D engine imports, WebGL check and service-worker registration.
- vite.config.ts: split Three.js and Rapier into dedicated production chunks.
- scripts/verify-branding.mjs: checks core brand asset paths and the static preloader lifecycle.
- public/brand/: vector logos, icons, background artwork and social image.

## Asset and dependency licensing

Brand marks, interface styling and procedural vehicle/environment geometry are project-authored. Third-party runtime dependencies retain their respective licenses; see package metadata. No third-party vehicle, brand, music or track assets are bundled. System fonts are used without remote font requests.
