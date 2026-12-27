import type { GameSnapshot } from "./game";
import { VEHICLES } from "./game";
import type { PlayerSave, VehicleId } from "./storage";

export interface UIActions {
  start: (mode: "quick" | "time" | "free", vehicle: VehicleId) => void;
  pause: () => void;
  resume: () => void;
  backToMenu: () => void;
  camera: () => void;
  save: (mutator: (save: PlayerSave) => void) => void;
  setting: (quality: PlayerSave["settings"]["quality"], shadows: boolean) => void;
  volume: (volume: number) => void;
  vehicleSelected: (vehicle: VehicleId) => void;
  fullscreen: () => void;
  soundUnlock: () => void;
}

const screens = ["menu", "modes", "garage", "settings", "stats", "credits", "pause", "results"] as const;
type Screen = typeof screens[number];

function formatTime(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return "--:--.---";
  const minutes = Math.floor(seconds / 60);
  const remainder = (seconds % 60).toFixed(3).padStart(6, "0");
  return String(minutes).padStart(2, "0") + ":" + remainder;
}

export class GameUI {
  private screen: Screen = "menu";
  private isPlaying = false;
  private selectedMode: "quick" | "time" | "free" = "quick";
  private selectedVehicle: VehicleId;
  private hud?: HTMLElement;
  private currentSave: PlayerSave;
  private lastSnapshot?: GameSnapshot;

  constructor(private readonly root: HTMLElement, save: PlayerSave, private readonly actions: UIActions) {
    this.currentSave = structuredClone(save);
    this.selectedVehicle = save.selectedVehicle;
    this.renderShell();
    this.bind();
    this.show("menu");
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="vignette"></div>
      <header class="topbar">
        <button class="wordmark" data-action="home" aria-label="NYXVELO home"><img class="wordmark-logo" src="/brand/logo/nyxvelo-secondary.svg" alt="NYXVELO — Night Circuit Racing" /></button>
        <div class="topbar-right"><span class="topbar-status"><i></i> NIGHT CIRCUIT / 01</span><span class="topbar-divider"></span><span class="topbar-credit" id="top-credits">0 CR</span><button class="icon-button" data-action="fullscreen" aria-label="Toggle fullscreen">⛶</button><button class="icon-button" data-action="settings" aria-label="Settings">⌘</button></div>
      </header>
      <main class="screens">
        <section class="screen menu-screen" data-screen="menu">
          <div class="menu-copy">
            <div class="eyebrow"><span class="eyebrow-line"></span> NIGHT CIRCUIT RACING / 01</div>
            <h1>OWN THE<br/><em>NIGHT.</em></h1>
            <p class="hero-copy">OWN THE NIGHT. RULE THE LINE.<br/>Precision-built for the hours after dark.</p>
            <button class="primary-cta" data-action="modes"><span>ENTER THE GRID</span><b>↗</b></button>
            <div class="menu-meta"><span>BUILT FOR THE THRILL</span><span class="meta-rule"></span><span>NYXVELO / CIRCUIT 01</span></div>
          </div>
          <nav class="side-nav">
            <button class="nav-item active" data-action="modes"><span>01</span> PLAY <b>↗</b></button>
            <button class="nav-item" data-action="garage"><span>02</span> GARAGE <b>↗</b></button>
            <button class="nav-item" data-action="stats"><span>03</span> STATISTICS <b>↗</b></button>
            <button class="nav-item" data-action="settings"><span>04</span> SETTINGS <b>↗</b></button>
            <button class="nav-item" data-action="credits"><span>05</span> CREDITS <b>↗</b></button>
          </nav>
          <div class="menu-bottom"><span>A CEYLIVO GAMES PRODUCTION</span><span>BUILD 01.26 <i>◆</i></span></div>
          <div class="vertical-label">THE CITY NEVER SLEEPS</div>
        </section>

        <section class="screen panel-screen" data-screen="modes">
          <div class="panel-head"><div><div class="eyebrow">CHOOSE YOUR RUN</div><h2>SELECT <em>MODE</em></h2></div><button class="back-button" data-action="home">← BACK</button></div>
          <div class="mode-grid">
            <button class="mode-card" data-action="select-mode" data-mode="quick"><span class="mode-index">01 / COMPETITIVE</span><span class="mode-art mode-art-race"><i>↗</i></span><strong>QUICK RACE</strong><small>3 LAPS · 4 RIVALS · FULL THROTTLE</small><span class="mode-arrow">↗</span></button>
            <button class="mode-card" data-action="select-mode" data-mode="time"><span class="mode-index">02 / SOLO</span><span class="mode-art mode-art-time"><i>◷</i></span><strong>TIME TRIAL</strong><small>1 LAP · CHASE YOUR RECORD</small><span class="mode-arrow">↗</span></button>
            <button class="mode-card" data-action="select-mode" data-mode="free"><span class="mode-index">03 / EXPLORE</span><span class="mode-art mode-art-free"><i>⌁</i></span><strong>FREE DRIVE</strong><small>NO CLOCK · NO RULES · JUST DRIVE</small><span class="mode-arrow">↗</span></button>
          </div>
          <div class="panel-foot"><span>NYXVELO / NIGHT CIRCUIT RACING</span><span>SELECT A MODE TO CONTINUE</span></div>
        </section>

        <section class="screen panel-screen" data-screen="garage">
          <div class="panel-head"><div><div class="eyebrow">YOUR MACHINES</div><h2>THE <em>GARAGE</em></h2></div><button class="back-button" data-action="home">← BACK</button></div>
          <div class="garage-layout">
            <div class="garage-visual"><div class="garage-glow"></div><div class="garage-car-number">0<span id="garage-index">1</span></div><div class="garage-car-name" id="garage-name">SPECTRE R</div><div class="garage-car-class" id="garage-class">SPORT / RWD</div><div class="garage-specs" id="garage-specs"></div></div>
            <div class="vehicle-list" id="vehicle-list"></div>
          </div>
          <div class="panel-foot"><span>ALL VEHICLES AVAILABLE</span><span>SELECT A VEHICLE / CONFIRM IN MODE</span></div>
        </section>

        <section class="screen panel-screen" data-screen="settings">
          <div class="panel-head"><div><div class="eyebrow">MAKE IT YOURS</div><h2>GAME <em>SETTINGS</em></h2></div><button class="back-button" data-action="home">← BACK</button></div>
          <div class="settings-layout">
            <div class="settings-group"><span class="settings-label">VISUALS</span><label class="setting-row"><span>Graphics quality<small>Rendering detail and resolution</small></span><select id="quality-select"><option value="low">LOW</option><option value="medium">MEDIUM</option><option value="high">HIGH</option></select></label><label class="setting-row"><span>Dynamic shadows<small>High quality only</small></span><input id="shadow-toggle" type="checkbox"/></label><label class="setting-row"><span>Reduced motion<small>Minimise menu and camera motion</small></span><input id="motion-toggle" type="checkbox"/></label></div>
            <div class="settings-group"><span class="settings-label">AUDIO</span><label class="setting-row"><span>Master volume<small>Engine and interface effects</small></span><input id="volume-slider" type="range" min="0" max="1" step="0.01"/></label><div class="setting-tip">Audio is generated locally by the Web Audio API. No external audio files are requested.</div></div>
            <div class="settings-group"><span class="settings-label">CONTROLS</span><div class="key-grid"><span><b>W / ↑</b> ACCELERATE</span><span><b>S / ↓</b> BRAKE / REVERSE</span><span><b>A D / ← →</b> STEER</span><span><b>SPACE</b> HANDBRAKE</span><span><b>SHIFT</b> NITRO</span><span><b>C</b> CAMERA</span><span><b>ESC</b> PAUSE</span></div></div>
          </div>
          <div class="panel-foot"><span>SETTINGS SAVE AUTOMATICALLY</span><span>ESC TO PAUSE DURING A RUN</span></div>
        </section>

        <section class="screen panel-screen" data-screen="stats">
          <div class="panel-head"><div><div class="eyebrow">YOUR NIGHT SHIFT</div><h2>DRIVER <em>RECORD</em></h2></div><button class="back-button" data-action="home">← BACK</button></div>
          <div class="stats-grid" id="stats-grid"></div>
          <div class="record-list"><div class="settings-label">PERSONAL BESTS</div><div id="record-rows"></div></div>
          <div class="panel-foot"><span>LOCAL DRIVER PROFILE</span><span>PROGRESS SAVED ON THIS DEVICE</span></div>
        </section>

        <section class="screen panel-screen" data-screen="credits">
          <div class="panel-head"><div><div class="eyebrow">THE PEOPLE AND THE MACHINE</div><h2>GAME <em>CREDITS</em></h2></div><button class="back-button" data-action="home">← BACK</button></div>
          <div class="credits-copy"><img class="credits-logo" src="/brand/logo/nyxvelo-stacked.svg" alt="NYXVELO — Night Circuit Racing" /><h3>A CEYLIVO GAMES PRODUCTION</h3><p>NYXVELO is an independent premium 3D racing experience. NYX is the night. VELO is velocity. One circuit. One racing line. Your mark.</p><div class="credit-columns"><div><small>ENGINE</small><b>THREE.JS / WEBGL</b></div><div><small>PHYSICS</small><b>RAPIER 3D</b></div><div><small>ARCHITECTURE</small><b>VITE / TYPESCRIPT</b></div><div><small>DESIGN & BUILD</small><b>CEYLIVO STUDIO</b></div></div><span class="credits-note">ORIGINAL PROCEDURAL VEHICLES & ENVIRONMENT / NO COMMERCIAL GAME ASSETS</span></div>
          <div class="panel-foot"><span>MADE FOR THE OPEN WEB</span><span>NYXVELO / OWN THE NIGHT. RULE THE LINE.</span></div>
        </section>

        <section class="screen pause-screen" data-screen="pause">
          <div class="pause-card"><div class="eyebrow">RUN SUSPENDED</div><h2>TAKE A <em>BREATHER.</em></h2><p>The streets will be here when you're ready.</p><button class="primary-cta" data-action="resume"><span>RESUME DRIVE</span><b>↗</b></button><button class="text-action" data-action="restart">RESTART RUN</button><button class="text-action" data-action="home">RETURN TO MENU</button></div>
        </section>

        <section class="screen result-screen" data-screen="results">
          <div class="result-card"><div class="eyebrow">NYXVELO / RACE COMPLETE</div><h2>LINE <em>OWNED.</em></h2><div class="result-position" id="result-position">01<span>ST</span></div><div class="result-stats"><div><small>RACE TIME</small><b id="result-time">00:00.000</b></div><div><small>BEST LAP</small><b id="result-lap">00:00.000</b></div><div><small>CREDITS EARNED</small><b id="result-reward">+000 CR</b></div></div><button class="primary-cta" data-action="again"><span>RACE AGAIN</span><b>↗</b></button><button class="text-action" data-action="home">BACK TO GARAGE</button></div>
        </section>
      </main>

      <section class="hud" id="hud" aria-live="polite">
        <div class="hud-top-left"><div class="hud-brand"><img src="/brand/logo/nyxvelo-symbol.svg" alt="NYXVELO" /><span>NYXVELO <small>NIGHT CIRCUIT</small></span></div><div class="race-chip"><i></i><span id="hud-mode">QUICK RACE</span></div><div class="hud-lap"><span id="hud-lap">LAP 01 / 03</span><div class="progress-track"><i id="hud-progress"></i></div></div></div>
        <div class="hud-top-right"><div class="position-block"><strong id="hud-position">01</strong><span>POSITION</span></div><div class="hud-timer"><span>TIME</span><b id="hud-timer">00:00.000</b></div></div>
        <div class="speed-block"><div class="speed-value"><strong id="hud-speed">000</strong><span>KM/H</span></div><div class="speed-bottom"><div><small>GEAR</small><b id="hud-gear">N</b></div><div class="rpm-wrap"><div class="rpm-label"><small>RPM</small><b id="hud-rpm">0000</b></div><div class="rpm-track"><i id="hud-rpm-fill"></i></div></div></div><div class="nitro-wrap"><span>NITRO</span><div><i id="hud-nitro"></i></div></div></div>
        <button class="hud-pause" data-action="pause" aria-label="Pause">Ⅱ</button>
        <button class="hud-camera" data-action="camera">CAM <b>01</b></button>
        <div class="countdown" id="countdown"></div>
        <div class="touch-controls">
          <div class="touch-steer"><button data-control="left" aria-label="Steer left">←</button><button data-control="right" aria-label="Steer right">→</button></div>
          <div class="touch-drive"><button data-control="brake">BRAKE</button><button data-control="handbrake">HB</button><button data-control="nitro">N₂O</button><button class="accelerate" data-control="accelerate">GO</button></div>
        </div>
      </section>
      <div class="loading-screen" id="loading"><img class="loading-logo" src="/brand/logo/nyxvelo-stacked.svg" alt="NYXVELO" /><div class="loading-label">NIGHT CIRCUIT RACING</div><div class="loading-tagline">OWN THE NIGHT. RULE THE LINE.</div><div class="loading-bar"><i></i></div><small>A CEYLIVO GAMES PRODUCTION</small></div>
      <div class="toast" id="toast" role="status"></div>
    `;
    this.hud = this.root.querySelector("#hud") as HTMLElement;
    this.renderGarage();
    this.renderSettings();
    this.renderStats();
    this.updateCredits();
  }

  private bind(): void {
    this.root.addEventListener("click", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      this.actions.soundUnlock();
      switch (action) {
        case "home": this.actions.backToMenu(); this.show("menu"); break;
        case "modes": this.show("modes"); break;
        case "garage": this.show("garage"); break;
        case "settings": this.show("settings"); break;
        case "fullscreen": this.actions.fullscreen(); break;
        case "stats": this.renderStats(); this.show("stats"); break;
        case "credits": this.show("credits"); break;
        case "pause": this.actions.pause(); this.show("pause"); break;
        case "resume": this.actions.resume(); this.showHud(); break;
        case "camera": this.actions.camera(); break;
        case "restart": this.actions.start(this.selectedMode, this.selectedVehicle); this.showHud(); break;
        case "again": this.actions.start(this.selectedMode, this.selectedVehicle); this.showHud(); break;
        case "select-mode": {
          const mode = button.dataset.mode as "quick" | "time" | "free";
          if (mode) { this.selectedMode = mode; this.actions.start(mode, this.selectedVehicle); this.showHud(); }
          break;
        }
        case "select-vehicle": {
          const vehicle = button.dataset.vehicle as VehicleId;
          if (vehicle) {
            this.selectedVehicle = vehicle;
            this.actions.save((save) => { save.selectedVehicle = vehicle; });
            this.actions.vehicleSelected(vehicle);
            this.renderGarage();
            this.toast(VEHICLES.find((v) => v.id === vehicle)?.name + " SELECTED");
          }
          break;
        }
      }
    });

    this.root.querySelector("#quality-select")?.addEventListener("change", () => this.saveSettings());
    this.root.querySelector("#shadow-toggle")?.addEventListener("change", () => this.saveSettings());
    this.root.querySelector("#motion-toggle")?.addEventListener("change", () => this.saveSettings());
    this.root.querySelector("#volume-slider")?.addEventListener("input", () => {
      const volume = Number((this.root.querySelector("#volume-slider") as HTMLInputElement).value);
      this.actions.volume(volume);
      this.actions.save((save) => { save.settings.masterVolume = volume; });
    });
    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.repeat) return;
      if (this.screen === "pause") {
        this.actions.resume();
        this.showHud();
      } else if (this.isPlaying) {
        this.actions.pause();
        this.show("pause");
      }
    });
  }

  show(screen: Screen): void {
    this.screen = screen;
    this.isPlaying = screen === "pause";
    for (const name of screens) {
      const el = this.root.querySelector<HTMLElement>(`[data-screen="${name}"]`);
      el?.classList.toggle("active", name === screen);
    }
    this.hud?.classList.toggle("visible", false);
    this.root.classList.toggle("in-game", false);
    this.updateCredits();
  }

  showHud(): void {
    this.screen = "menu";
    this.isPlaying = true;
    for (const name of screens) this.root.querySelector<HTMLElement>(`[data-screen="${name}"]`)?.classList.remove("active");
    this.hud?.classList.add("visible");
    this.root.classList.add("in-game");
  }

  update(snapshot: GameSnapshot): void {
    this.lastSnapshot = snapshot;
    if (!this.isPlaying || this.screen === "results") return;
    this.hud?.classList.add("visible");
    const set = (selector: string, value: string) => { const el = this.root.querySelector<HTMLElement>(selector); if (el) el.textContent = value; };
    set("#hud-speed", String(snapshot.speed).padStart(3, "0"));
    set("#hud-rpm", String(snapshot.rpm).padStart(4, "0"));
    set("#hud-gear", String(snapshot.speed < 1 ? "N" : snapshot.gear));
    set("#hud-lap", snapshot.totalLaps ? `LAP ${String(snapshot.lap).padStart(2, "0")} / ${String(snapshot.totalLaps).padStart(2, "0")}` : "OPEN SESSION");
    set("#hud-position", String(snapshot.position).padStart(2, "0"));
    set("#hud-timer", formatTime(snapshot.timer));
    set("#hud-mode", snapshot.mode === "quick" ? "QUICK RACE" : snapshot.mode === "time" ? "TIME TRIAL" : "FREE DRIVE");
    const progress = this.root.querySelector<HTMLElement>("#hud-progress");
    if (progress) progress.style.width = `${snapshot.progress}%`;
    const rpm = this.root.querySelector<HTMLElement>("#hud-rpm-fill");
    if (rpm) rpm.style.width = `${Math.min(100, snapshot.rpm / 7800 * 100)}%`;
    const nitro = this.root.querySelector<HTMLElement>("#hud-nitro");
    if (nitro) nitro.style.width = `${snapshot.nitro * 100}%`;
    const countdown = this.root.querySelector<HTMLElement>("#countdown");
    if (countdown) {
      countdown.textContent = snapshot.countdown > 0 ? String(Math.ceil(snapshot.countdown)) : "";
      countdown.classList.toggle("active", snapshot.countdown > 0);
    }
    this.root.querySelector<HTMLElement>(".hud-camera b")!.textContent = "01";
  }

  updateCamera(mode: number): void {
    const label = this.root.querySelector<HTMLElement>(".hud-camera b");
    if (label) label.textContent = String(mode + 1).padStart(2, "0");
  }

  finish(result: { position: number; time: number; reward: number; bestLap: number }): void {
    const ordinal = result.position === 1 ? "ST" : result.position === 2 ? "ND" : result.position === 3 ? "RD" : "TH";
    this.root.querySelector("#result-position")!.innerHTML = `${String(result.position).padStart(2, "0")}<span>${ordinal}</span>`;
    this.root.querySelector("#result-time")!.textContent = formatTime(result.time);
    this.root.querySelector("#result-lap")!.textContent = formatTime(result.bestLap);
    this.root.querySelector("#result-reward")!.textContent = `+${result.reward} CR`;
    this.actions.save((save) => {
      save.completedRaces += 1;
      save.credits += result.reward;
      if (result.bestLap && (!save.bestLaps[this.selectedMode] || result.bestLap < save.bestLaps[this.selectedMode]!)) save.bestLaps[this.selectedMode] = result.bestLap;
    });
    this.updateCredits();
    this.show("results");
  }

  updateSave(save: PlayerSave): void {
    this.currentSave = structuredClone(save);
    this.updateCredits();
    if (this.screen === "garage") this.renderGarage();
    if (this.screen === "settings") this.renderSettings();
  }

  private renderGarage(): void {
    const list = this.root.querySelector<HTMLElement>("#vehicle-list");
    if (!list) return;
    list.innerHTML = VEHICLES.map((vehicle, index) => `
      <button class="vehicle-choice ${vehicle.id === this.selectedVehicle ? "selected" : ""}" data-action="select-vehicle" data-vehicle="${vehicle.id}">
        <span class="vehicle-choice-index">0${index + 1}</span><span class="vehicle-choice-swatch" style="--swatch:#${vehicle.color.toString(16).padStart(6, "0")}"></span><span class="vehicle-choice-name">${vehicle.name}<small>${vehicle.className}</small></span><span class="vehicle-choice-arrow">↗</span>
      </button>`).join("");
    const selected = VEHICLES.find((vehicle) => vehicle.id === this.selectedVehicle) ?? VEHICLES[0]!;
    const idx = VEHICLES.indexOf(selected) + 1;
    this.root.querySelector("#garage-index")!.textContent = String(idx).padStart(2, "0");
    this.root.querySelector("#garage-name")!.textContent = selected.name;
    this.root.querySelector("#garage-class")!.textContent = selected.className + " / NIGHT SPEC";
    this.root.querySelector("#garage-specs")!.innerHTML = [
      ["TOP SPEED", Math.round(selected.topSpeed * 3.6) + " KM/H"],
      ["ACCELERATION", selected.acceleration + " M/S²"],
      ["HANDLING", Math.round(selected.handling * 50) + "/100"],
      ["MASS", selected.mass.toLocaleString() + " KG"]
    ].map(([label, value]) => `<div><small>${label}</small><b>${value}</b></div>`).join("");
  }

  private renderSettings(): void {
    const quality = this.root.querySelector<HTMLSelectElement>("#quality-select");
    const shadows = this.root.querySelector<HTMLInputElement>("#shadow-toggle");
    const motion = this.root.querySelector<HTMLInputElement>("#motion-toggle");
    const volume = this.root.querySelector<HTMLInputElement>("#volume-slider");
    if (quality) quality.value = this.currentSave.settings.quality;
    if (shadows) shadows.checked = this.currentSave.settings.shadows;
    if (motion) motion.checked = this.currentSave.settings.reducedMotion;
    if (volume) volume.value = String(this.currentSave.settings.masterVolume);
  }

  private saveSettings(): void {
    const quality = (this.root.querySelector("#quality-select") as HTMLSelectElement).value as PlayerSave["settings"]["quality"];
    const shadows = (this.root.querySelector("#shadow-toggle") as HTMLInputElement).checked;
    const reducedMotion = (this.root.querySelector("#motion-toggle") as HTMLInputElement).checked;
    this.actions.save((save) => {
      save.settings.quality = quality;
      save.settings.shadows = shadows;
      save.settings.reducedMotion = reducedMotion;
    });
    this.actions.setting(quality, shadows);
    this.root.classList.toggle("reduced-motion", reducedMotion);
  }

  private renderStats(): void {
    const best = Object.values(this.currentSave.bestLaps);
    const fastest = best.length ? Math.min(...best) : 0;
    const grid = this.root.querySelector("#stats-grid");
    if (grid) grid.innerHTML = [
      ["RACES FINISHED", String(this.currentSave.completedRaces).padStart(2, "0")],
      ["CREDITS EARNED", this.currentSave.credits.toLocaleString()],
      ["PERSONAL BESTS", String(best.length).padStart(2, "0")],
      ["FASTEST LAP", formatTime(fastest)]
    ].map(([label, value]) => `<div class="stat-card"><small>${label}</small><strong>${value}</strong><span>NEON DISTRICT / 01</span></div>`).join("");
    const rows = this.root.querySelector("#record-rows");
    if (rows) rows.innerHTML = ["quick", "time", "free"].map((key) => `<div><span>${key === "quick" ? "QUICK RACE" : key === "time" ? "TIME TRIAL" : "FREE DRIVE"}</span><b>${formatTime(this.currentSave.bestLaps[key] ?? 0)}</b></div>`).join("");
  }

  private updateCredits(): void {
    const el = this.root.querySelector("#top-credits");
    if (el) el.textContent = this.currentSave.credits.toLocaleString() + " CR";
  }

  private toast(message: string): void {
    const toast = this.root.querySelector<HTMLElement>("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 1800);
  }
}