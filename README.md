# NIGHTLINE

A browser-native 3D night racing game built with Vite, TypeScript, Three.js and Rapier 3D. Designed as a static application for Cloudflare Pages Free.

## Current gameplay

- Cinematic 3D night circuit with procedural road, barriers, city buildings, lighting and skyline.
- Custom original sports, muscle and hypercar-style vehicles.
- Rapier 3D vehicle rigid body and track-side collision colliders.
- Three modes: Quick Race (AI opponents and three laps), Time Trial and Free Drive.
- Keyboard, touch and standard browser gamepad input.
- Third-person chase, close chase and elevated camera views.
- Speed, RPM, gear, lap, timer, race-position, countdown and nitro HUD.
- Local Web Audio engine tone, menu sound effects, vehicle garage and customization by vehicle choice.
- Quality, shadows, reduced-motion and volume settings.
- LocalStorage records, race credits and personal best lap data.

Vehicle bodies and the urban track are original procedural geometry. No commercial game assets or remote asset APIs are required.

## Development

- Node.js 20.19+ (or 22.12+)
- `npm install`
- `npm run dev`

## Quality checks

- `npm run typecheck`
- `npm run build`
- `npm run preview`

The production build is emitted to `dist/`.

## Cloudflare Pages

Connect the repository to a Cloudflare Pages project and use:

- Framework preset: **Vite**
- Build command: `npm run build`
- Build output directory: `dist`
- Node.js version: `22`

No Workers, Pages Functions, server, database, external API or paid service is required.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | W / Arrow Up | GO |
| Brake / reverse | S / Arrow Down | BRAKE |
| Steer | A / D or Arrow keys | Left / Right |
| Handbrake | Space | HB |
| Nitro | Shift | N₂O |
| Change camera | C | CAM button |
| Pause / resume | Escape | Pause button |

A standard gamepad is supported where the browser exposes the Gamepad API.

## Architecture

- `src/game.ts`: Three.js renderer, procedural circuit and city, Rapier world, vehicle simulation, AI opponents, chase camera and race state.
- `src/input.ts`: keyboard, pointer/touch and gamepad input.
- `src/ui.ts`: menus, garage, settings, statistics, HUD and results.
- `src/storage.ts`: validated versioned LocalStorage profile.
- `src/audio.ts`: Web Audio engine and effects.
- `src/main.ts`: WebGL capability check and application bootstrap.

## Asset licensing

All project-authored geometry, interface styling and audio fallback code are original. Third-party runtime dependencies retain their respective licenses; see package metadata. No third-party vehicle, brand, music or track assets are included.
