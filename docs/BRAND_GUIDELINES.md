# NYXVELO Brand Guidelines

**Version:** 1.0  
**Product descriptor:** NIGHT CIRCUIT RACING  
**Pronunciation:** NIKS-veh-loh  
**Studio credit:** A CEYLIVO GAMES PRODUCTION

## 1. Brand foundation

NYXVELO is a premium independent 3D night-circuit racing game. The name combines **NYX**, the night, with **VELO**, velocity and movement. The identity communicates speed, precision, engineering, competition and a composed premium attitude.

**Primary tagline:** OWN THE NIGHT. RULE THE LINE.  
**Secondary tagline:** BUILT FOR THE THRILL.

Write the name as **NYXVELO** in uppercase. Do not split, hyphenate or pluralise it as a product name. Pronounce it NIKS-veh-loh.

## 2. Logo system

The identity uses the Circuit Apex mark: a top-down urban circuit with a defined apex and racing-line exit. It pairs with the custom NYXVELO vector wordmark drawn from angular, open-stroke letterforms.

| Asset | Use |
|---|---|
| nyxvelo-primary.svg | Main signature with descriptor and cyan mark |
| nyxvelo-secondary.svg | Compact horizontal lockup |
| nyxvelo-stacked.svg | Centered/square compositions |
| nyxvelo-wordmark.svg | Custom wordmark-only signature |
| nyxvelo-symbol.svg | App icon, favicon and small UI placements |
| nyxvelo-monochrome.svg | Single-colour neutral applications |
| nyxvelo-white.svg | Dark backgrounds |
| nyxvelo-black.svg | Light backgrounds |

### Clear space and minimum size

- Keep clear space around the logo at least the height of the Circuit Apex mark's primary track stroke.
- Do not place text, borders or other marks inside that clear-space zone.
- Primary/secondary lockups: minimum 150 CSS px wide for digital use.
- Stacked lockup: minimum 104 CSS px wide.
- Symbol: minimum 20 × 20 CSS px; use the dedicated icon asset below that size.

### Correct use

Use the primary mark on the game entry screen, secondary lockup in navigation, stacked lockup on loading/credits panels, and symbol in compact HUD/app contexts. On dark surfaces use the primary or white version. On light surfaces use the black or monochrome version.

### Incorrect use

Never stretch, skew, rotate, outline, add shadows directly to, recolour arbitrarily, crop, or rebuild the mark with typed letters. Do not add generic car silhouettes, lightning bolts or unapproved effects.

## 3. Colour palette

| Token | Hex | Role |
|---|---|---|
| Midnight | #090D14 | Main canvas and deepest backgrounds |
| Deep Graphite | #111823 | Navigation, cards and panels |
| Racing Asphalt | #1A2431 | Secondary surfaces and track-like layers |
| Titanium | #BBC6D2 | Neutral UI and secondary emphasis |
| Electric Cyan | #55D9E8 | Primary interactive accent and brand signal |
| Racing Ember | #FF7048 | Warnings, critical states and limited contrast |
| Pure White | #F4F7FA | Primary text and high-contrast marks |
| Muted Text | #8290A3 | Secondary labels and metadata |

Midnight and graphite dominate. Cyan is an accent, not a background colour. Ember is reserved for warnings, risk or a rare competitive moment; it is not a second primary accent. Maintain readable text contrast and never communicate state by colour alone.

## 4. Typography

- **Display:** locally available condensed system stack (Arial Narrow / Roboto Condensed / Aptos Narrow / Impact fallback). Use for headlines, car names and mode titles.
- **Interface:** system UI sans-serif stack. Use for navigation, controls, descriptions and labels.
- **Telemetry:** system monospace stack. Use tabular numerals for speed, RPM, lap times, position and statistics.

No remote font service or font download is required. Use uppercase sparingly for short labels; sentence case is preferred for longer guidance.

## 5. Interface principles

- Make driving information legible before decoration.
- Keep the visual hierarchy consistent: brand signal, page title, main action, supporting detail.
- Reserve cyan for actions, selection, progress and focus.
- Use titanium and muted text for secondary information.
- Use consistent spacing, restrained borders and short transitions.
- Keep hit targets comfortable on touch screens and preserve keyboard focus visibility.
- Never style a decorative control as an actionable button.
- Preserve game state, settings and player progress when updating the presentation.

## 6. Motion language

Use purposeful, short easing for menu entrance, selection, feedback and loading reveal. Vehicle and camera motion remains controlled by gameplay systems. Respect the system reduced-motion preference and the in-game reduced-motion setting. Avoid flashing, perpetual pulsing and large UI movement.

## 7. Product voice

Use concise, confident language. The voice is precise and performance-led, never shouty or overly esports-generic. Approved examples: "OWN THE NIGHT. RULE THE LINE.", "BUILT FOR THE THRILL.", "NIGHT CIRCUIT RACING."

## 8. Studio attribution

Use the exact credit **A CEYLIVO GAMES PRODUCTION** on launch/credits materials. Ceylivo Games is the production credit; NYXVELO remains the game/product brand.


## 8. Logo concept decision — Generation 02

Three vector directions were compared before updating the master artwork:

1. **Circuit Apex (selected):** a top-down circuit bend with a clear apex and racing-line exit. It communicates an actual racing environment, remains recognizable at favicon scale and naturally connects with the game's circuit identity.
2. **NYXVELO Monogram:** a custom N/X construction with an embedded track line. Strong wordmark compatibility, but less immediately readable as a circuit when reduced.
3. **Velocity Form:** a continuous directional line that accelerates through a controlled bend. Distinctive motion, but less ownable and more dependent on context.

The selected Circuit Apex geometry is the master mark used by the horizontal, stacked, symbol, monochrome, white, black, app, favicon, loading and social variants. Keep the master path consistent; only the application colours and lockup change. See `docs/NYXVELO_LOGO_CONCEPTS.html` for the visual comparison and scoring.
