/**
 * Fork : panneau « Maison » du miroir, construit à partir de Home Assistant.
 *
 * Les capteurs chiffrés (température, humidité, CO₂, consommation…) s’affichent en courbe sur
 * quelques heures ; les autres entités (lumières, portes, prises, serrures, volets…) en pastille
 * avec leur état en mots. Rien n’est commandé d’ici : le panneau ne fait que lire.
 */
import type { HomeAssistantEntity } from './home-assistant.js';

export type HomePanelMode = 'chart' | 'tile';

export interface HomePanelEntry {
  entityId: string;
  mode: HomePanelMode;
}

export interface HomePanelSettings {
  enabled: boolean;
  /** Dans l’ordre d’affichage. */
  entries: HomePanelEntry[];
  /** Durée couverte par les courbes. */
  hours: number;
}

export const HOME_PANEL_HOURS = [6, 12, 24, 48] as const;
export const HOME_PANEL_MAX_CHARTS = 4;
export const HOME_PANEL_MAX_TILES = 12;
/** Points d’une courbe, au plus : un par case de temps. */
export const HOME_PANEL_BUCKETS = 72;

export const defaultHomePanelSettings: HomePanelSettings = {
  enabled: false,
  entries: [],
  hours: 24,
};

export interface HomePanelChart {
  entityId: string;
  name: string;
  unit: string | null;
  deviceClass: string | null;
  /** Valeur actuelle ; null si Home Assistant ne la donne pas en nombre. */
  value: number | null;
  /** [instant en ms, moyenne de la case], dans l’ordre du temps. */
  points: [number, number][];
  min: number | null;
  max: number | null;
  /** Début et fin de la période affichée, en ms. */
  from: number;
  to: number;
}

export interface HomePanelTile {
  entityId: string;
  name: string;
  domain: string;
  deviceClass: string | null;
  /** État en mots : « Allumée », « Ouverte », « 21,5 °C »… */
  label: string;
  /** Allumé, ouvert, détecté, déverrouillé : la pastille s’éclaire. */
  active: boolean;
  unavailable: boolean;
}

export interface HomePanelView {
  charts: HomePanelChart[];
  tiles: HomePanelTile[];
  /** Home Assistant injoignable : dernières valeurs connues. */
  offline: boolean;
}

const UNAVAILABLE = new Set(['unavailable', 'unknown', '']);

/** Nombre lu dans un état Home Assistant, ou null. */
export function numericState(state: string | null | undefined): number | null {
  if (state === null || state === undefined || UNAVAILABLE.has(state)) return null;
  const value = Number(state);
  return Number.isFinite(value) ? value : null;
}

/** Une courbe a du sens : capteur, nombre réglable ou compteur dont l’état est un nombre. */
export function chartable(entity: Pick<HomeAssistantEntity, 'domain' | 'state'>): boolean {
  return (
    (entity.domain === 'sensor' ||
      entity.domain === 'input_number' ||
      entity.domain === 'counter') &&
    numericState(entity.state) !== null
  );
}

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export function formatValue(value: number, unit: string | null | undefined): string {
  const text = number.format(value);
  if (!unit) return text;
  // « 21,5 °C », « 54 % » : espace insécable devant l’unité, comme en français.
  return text + ' ' + unit;
}

const openClasses = new Set(['door', 'window', 'opening', 'garage_door', 'garage']);
const presenceClasses = new Set(['motion', 'occupancy', 'presence', 'moving']);

/** État en mots et pastille allumée ou non, selon le domaine et la classe de l’entité. */
export function describeEntity(entity: HomeAssistantEntity): {
  label: string;
  active: boolean;
  unavailable: boolean;
} {
  const state = entity.state;
  if (UNAVAILABLE.has(state)) return { label: 'Indisponible', active: false, unavailable: true };
  const on = state === 'on';
  const deviceClass = entity.deviceClass ?? null;
  switch (entity.domain) {
    case 'light':
      return {
        label: on
          ? entity.brightnessPct !== null && entity.brightnessPct !== undefined
            ? `Allumée · ${Math.round(entity.brightnessPct)} %`
            : 'Allumée'
          : 'Éteinte',
        active: on,
        unavailable: false,
      };
    case 'switch':
    case 'input_boolean':
    case 'fan':
    case 'script':
      return { label: on ? 'Allumé' : 'Éteint', active: on, unavailable: false };
    case 'binary_sensor':
      if (deviceClass && openClasses.has(deviceClass))
        return { label: on ? 'Ouvert' : 'Fermé', active: on, unavailable: false };
      if (deviceClass && presenceClasses.has(deviceClass))
        return { label: on ? 'Présence' : 'Personne', active: on, unavailable: false };
      if (deviceClass === 'moisture')
        return { label: on ? 'Fuite !' : 'Sec', active: on, unavailable: false };
      if (deviceClass === 'smoke' || deviceClass === 'gas' || deviceClass === 'carbon_monoxide')
        return { label: on ? 'Alerte !' : 'Normal', active: on, unavailable: false };
      return { label: on ? 'Actif' : 'Inactif', active: on, unavailable: false };
    case 'lock':
      return state === 'locked'
        ? { label: 'Verrouillée', active: false, unavailable: false }
        : state === 'unlocked'
          ? { label: 'Déverrouillée', active: true, unavailable: false }
          : { label: capitalized(state), active: true, unavailable: false };
    case 'cover': {
      const labels: Record<string, string> = {
        open: 'Ouvert',
        closed: 'Fermé',
        opening: 'S’ouvre…',
        closing: 'Se ferme…',
      };
      const position = entity.attributes?.current_position;
      const label =
        state === 'open' && typeof position === 'number' && position < 100
          ? `Ouvert · ${position} %`
          : (labels[state] ?? capitalized(state));
      return { label, active: state !== 'closed', unavailable: false };
    }
    case 'climate': {
      const current = entity.attributes?.current_temperature;
      const modes: Record<string, string> = {
        heat: 'chauffe',
        cool: 'refroidit',
        heat_cool: 'auto',
        auto: 'auto',
        off: 'arrêt',
        dry: 'déshumidifie',
        fan_only: 'ventile',
      };
      const mode = modes[state] ?? state;
      return {
        label:
          typeof current === 'number'
            ? `${formatValue(current, '°C')} · ${mode}`
            : capitalized(mode),
        active: state !== 'off',
        unavailable: false,
      };
    }
    default: {
      const value = numericState(state);
      return {
        label: value !== null ? formatValue(value, entity.unit) : capitalized(state),
        active: false,
        unavailable: false,
      };
    }
  }
}

function capitalized(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1).replaceAll('_', ' ') : text;
}

/** Cases de temps d’une courbe : somme et nombre de mesures, indexées par début de case. */
export type Buckets = Map<number, { sum: number; count: number }>;

export function bucketSize(hours: number): number {
  return Math.round((hours * 3_600_000) / HOME_PANEL_BUCKETS);
}

export function addSample(buckets: Buckets, size: number, at: number, value: number): void {
  const key = Math.floor(at / size) * size;
  const bucket = buckets.get(key);
  if (bucket) {
    bucket.sum += value;
    bucket.count += 1;
  } else buckets.set(key, { sum: value, count: 1 });
}

/** Retire les cases plus anciennes que la période. */
export function trimBuckets(buckets: Buckets, from: number, size: number): void {
  for (const key of buckets.keys()) if (key + size <= from) buckets.delete(key);
}

/**
 * Historique compact de Home Assistant (`history/history_during_period`, `minimal_response`)
 * réparti en cases. Une valeur non numérique (indisponible) est ignorée. L’état de début de
 * période peut dater d’avant `from` : il compte au début de la période.
 */
export function bucketsFromHistory(
  raw: unknown,
  entityId: string,
  from: number,
  size: number,
): Buckets {
  const buckets: Buckets = new Map();
  const list = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[entityId] : null;
  if (!Array.isArray(list)) return buckets;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const sample = item as Record<string, unknown>;
    const state =
      typeof sample.s === 'string'
        ? sample.s
        : typeof sample.state === 'string'
          ? sample.state
          : null;
    const value = numericState(state);
    if (value === null) continue;
    const seconds =
      typeof sample.lu === 'number'
        ? sample.lu
        : typeof sample.last_updated === 'string'
          ? Date.parse(sample.last_updated) / 1000
          : NaN;
    if (!Number.isFinite(seconds)) continue;
    addSample(buckets, size, Math.max(from, seconds * 1000), value);
  }
  return buckets;
}

/** Points de la courbe, au milieu de chaque case, dans l’ordre du temps. */
export function chartPoints(buckets: Buckets, size: number): [number, number][] {
  return [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([key, { sum, count }]) => [key + size / 2, sum / count]);
}
