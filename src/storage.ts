export type VehicleId = "spectre" | "vandal" | "aether";
export type Quality = "low" | "medium" | "high";

export interface PlayerSave {
  version: 1;
  credits: number;
  selectedVehicle: VehicleId;
  unlocked: VehicleId[];
  bestLaps: Record<string, number>;
  completedRaces: number;
  settings: {
    quality: Quality;
    masterVolume: number;
    reducedMotion: boolean;
    shadows: boolean;
  };
}

const KEY = "nightline.save.v1";
const DEFAULT_SAVE: PlayerSave = {
  version: 1,
  credits: 0,
  selectedVehicle: "spectre",
  unlocked: ["spectre", "vandal", "aether"],
  bestLaps: {},
  completedRaces: 0,
  settings: { quality: "high", masterVolume: 0.55, reducedMotion: false, shadows: true }
};

function numberIn(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export class SaveManager {
  private data: PlayerSave = this.load();

  private load(): PlayerSave {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return structuredClone(DEFAULT_SAVE);
      const parsed = JSON.parse(raw) as Partial<PlayerSave>;
      if (parsed.version !== 1) return structuredClone(DEFAULT_SAVE);
      const settings = parsed.settings ?? DEFAULT_SAVE.settings;
      const selected = ["spectre", "vandal", "aether"].includes(String(parsed.selectedVehicle))
        ? parsed.selectedVehicle as VehicleId : "spectre";
      const unlocked: VehicleId[] = Array.isArray(parsed.unlocked)
        ? parsed.unlocked.filter((v): v is VehicleId => ["spectre", "vandal", "aether"].includes(String(v)))
        : ["spectre"];
      const bestLaps: Record<string, number> = {};
      if (parsed.bestLaps && typeof parsed.bestLaps === "object") {
        for (const [key, value] of Object.entries(parsed.bestLaps)) {
          if (typeof value === "number" && Number.isFinite(value) && value > 0 && value < 3600) bestLaps[key] = value;
        }
      }
      return {
        version: 1,
        credits: Math.floor(numberIn(parsed.credits, 0, 9999999, 0)),
        selectedVehicle: selected,
        unlocked: unlocked.length ? Array.from(new Set(unlocked.concat("spectre" as VehicleId))) : ["spectre"],
        bestLaps,
        completedRaces: Math.floor(numberIn(parsed.completedRaces, 0, 999999, 0)),
        settings: {
          quality: ["low", "medium", "high"].includes(String(settings.quality)) ? settings.quality as Quality : "high",
          masterVolume: numberIn(settings.masterVolume, 0, 1, 0.55),
          reducedMotion: Boolean(settings.reducedMotion),
          shadows: settings.shadows !== false
        }
      };
    } catch {
      return structuredClone(DEFAULT_SAVE);
    }
  }

  get value(): Readonly<PlayerSave> { return this.data; }

  update(mutator: (save: PlayerSave) => void): void {
    mutator(this.data);
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* Private browsing or storage quota: game remains playable. */ }
  }

  recordRace(reward: number, lapKey: string, lapTime?: number): void {
    this.update((save) => {
      save.completedRaces += 1;
      save.credits = Math.min(9999999, save.credits + reward);
      if (lapTime && lapTime > 0 && (!save.bestLaps[lapKey] || lapTime < save.bestLaps[lapKey])) save.bestLaps[lapKey] = lapTime;
    });
  }

  recordLap(lapKey: string, lapTime: number): void {
    this.update((save) => {
      if (lapTime > 0 && (!save.bestLaps[lapKey] || lapTime < save.bestLaps[lapKey])) save.bestLaps[lapKey] = lapTime;
    });
  }
}