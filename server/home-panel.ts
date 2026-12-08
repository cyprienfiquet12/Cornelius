/**
 * Fork : panneau « Maison » du miroir (voir shared/home-panel.ts).
 *
 * Lit l’historique des capteurs choisis dans Home Assistant, le tient à jour avec les états
 * reçus en direct, et en tire la vue diffusée au miroir. Ses réglages vivent dans une table à
 * part, pour ne pas toucher au schéma d’origine.
 */
import type { DatabaseSync } from 'node:sqlite';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { HomeAssistantEntity } from '../shared/home-assistant.js';
import {
  HOME_PANEL_HOURS,
  HOME_PANEL_MAX_CHARTS,
  HOME_PANEL_MAX_TILES,
  addSample,
  bucketSize,
  bucketsFromHistory,
  chartPoints,
  defaultHomePanelSettings,
  describeEntity,
  numericState,
  trimBuckets,
  type Buckets,
  type HomePanelSettings,
  type HomePanelView,
} from '../shared/home-panel.js';
import { compile } from '../shared/validation.js';
import type { DiagnosticLog } from './logs.js';

/** Ce dont le panneau a besoin de Home Assistant (home-assistant.ts). */
export interface HomePanelSource {
  entityState(id: string): HomeAssistantEntity | null;
  isConnected(): boolean;
  history(entityIds: string[], start: Date): Promise<unknown>;
}

const ENTITY = '^[a-z_]+\\.[a-z0-9_]+$';
export const validSettings = compile<HomePanelSettings>({
  type: 'object',
  additionalProperties: false,
  required: ['enabled', 'entries', 'hours'],
  properties: {
    enabled: { type: 'boolean' },
    hours: { enum: [...HOME_PANEL_HOURS] },
    entries: {
      type: 'array',
      maxItems: HOME_PANEL_MAX_CHARTS + HOME_PANEL_MAX_TILES,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['entityId', 'mode'],
        properties: {
          entityId: { type: 'string', pattern: ENTITY, maxLength: 255 },
          mode: { enum: ['chart', 'tile'] },
        },
      },
    },
  },
});

/** Historique relu en entier toutes les 15 minutes ; les états en direct comblent l’écart. */
const HISTORY_REFRESH_MS = 15 * 60_000;
/** Nouvel essai après un échec de lecture de l’historique. */
const HISTORY_RETRY_MS = 60_000;
/** Un capteur bavard ne doit pas redessiner le miroir plus d’une fois toutes les 5 s. */
const PUBLISH_THROTTLE_MS = 5_000;

export class HomePanel {
  private settings: HomePanelSettings;
  private buckets = new Map<string, Buckets>();
  private nextHistory = 0;
  private loading = false;
  private generation = 0;
  private publishTimer: NodeJS.Timeout | null = null;
  private lastPublish = 0;
  private disposed = false;

  constructor(
    private readonly db: DatabaseSync,
    private readonly source: HomePanelSource,
    private readonly changed: () => void,
    private readonly now: () => number = Date.now,
    private readonly logs?: DiagnosticLog,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS fork_home_panel (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      settings TEXT NOT NULL
    ) STRICT`);
    this.settings = this.load();
  }

  private load(): HomePanelSettings {
    const row = this.db.prepare('SELECT settings FROM fork_home_panel WHERE id = 1').get();
    if (!row) return structuredClone(defaultHomePanelSettings);
    try {
      const parsed: unknown = JSON.parse(String(row.settings));
      return validSettings(parsed) ? parsed : structuredClone(defaultHomePanelSettings);
    } catch {
      return structuredClone(defaultHomePanelSettings);
    }
  }

  getSettings(): HomePanelSettings {
    return structuredClone(this.settings);
  }

  setSettings(settings: HomePanelSettings): HomePanelSettings {
    // Une entité une seule fois, et pas plus de courbes ni de pastilles que le miroir n’en montre.
    const seen = new Set<string>();
    let charts = 0;
    let tiles = 0;
    const entries = settings.entries.filter((entry) => {
      if (seen.has(entry.entityId)) return false;
      seen.add(entry.entityId);
      if (entry.mode === 'chart') return ++charts <= HOME_PANEL_MAX_CHARTS;
      return ++tiles <= HOME_PANEL_MAX_TILES;
    });
    const next = { ...settings, entries };
    this.db
      .prepare(
        `INSERT INTO fork_home_panel (id, settings) VALUES (1, ?)
         ON CONFLICT (id) DO UPDATE SET settings = excluded.settings`,
      )
      .run(JSON.stringify(next));
    const hoursChanged = next.hours !== this.settings.hours;
    this.settings = next;
    if (hoursChanged) this.buckets.clear();
    // Relire l’historique tout de suite : nouvelles courbes ou nouvelle durée.
    this.nextHistory = 0;
    this.generation += 1;
    this.tick();
    this.changed();
    return this.getSettings();
  }

  private chartIds(): string[] {
    return this.settings.entries
      .filter((entry) => entry.mode === 'chart')
      .map((entry) => entry.entityId);
  }

  /** Un état reçu en direct : ajouté à la courbe, le miroir redessiné sans excès. */
  stateChanged(entity: HomeAssistantEntity): void {
    if (!this.settings.enabled || this.disposed) return;
    const entry = this.settings.entries.find((item) => item.entityId === entity.id);
    if (!entry) return;
    if (entry.mode === 'chart') {
      const value = numericState(entity.state);
      const buckets = this.buckets.get(entity.id);
      if (value !== null && buckets) {
        const at = entity.observedAt ? Date.parse(entity.observedAt) : this.now();
        addSample(
          buckets,
          bucketSize(this.settings.hours),
          Number.isFinite(at) ? at : this.now(),
          value,
        );
      }
    }
    this.schedulePublish();
  }

  private schedulePublish(): void {
    if (this.publishTimer) return;
    const wait = Math.max(0, this.lastPublish + PUBLISH_THROTTLE_MS - this.now());
    this.publishTimer = setTimeout(() => {
      this.publishTimer = null;
      if (this.disposed) return;
      this.lastPublish = this.now();
      this.changed();
    }, wait);
    this.publishTimer.unref?.();
  }

  /** Appelé chaque seconde par le serveur : relit l’historique quand il est temps. */
  tick(): void {
    if (this.disposed || this.loading || !this.settings.enabled) return;
    const ids = this.chartIds();
    if (ids.length === 0 || this.now() < this.nextHistory || !this.source.isConnected()) return;
    this.loading = true;
    const generation = this.generation;
    const hours = this.settings.hours;
    const size = bucketSize(hours);
    const from = this.now() - hours * 3_600_000;
    this.source
      .history(ids, new Date(from))
      .then((raw) => {
        if (generation !== this.generation || this.disposed) return;
        for (const id of ids) this.buckets.set(id, bucketsFromHistory(raw, id, from, size));
        this.nextHistory = this.now() + HISTORY_REFRESH_MS;
        this.changed();
      })
      .catch((error: unknown) => {
        this.nextHistory = this.now() + HISTORY_RETRY_MS;
        this.logs?.write('warn', 'home-assistant', 'Historique illisible pour le panneau Maison', {
          error,
        });
      })
      .finally(() => {
        this.loading = false;
      });
  }

  /** Vue diffusée au miroir ; null quand le panneau est désactivé ou vide. */
  view(): HomePanelView | null {
    if (!this.settings.enabled || this.settings.entries.length === 0) return null;
    const now = this.now();
    const hours = this.settings.hours;
    const size = bucketSize(hours);
    const from = now - hours * 3_600_000;
    const view: HomePanelView = { charts: [], tiles: [], offline: !this.source.isConnected() };
    for (const entry of this.settings.entries) {
      const entity = this.source.entityState(entry.entityId);
      if (!entity) continue;
      if (entry.mode === 'chart') {
        const buckets = this.buckets.get(entity.id) ?? new Map();
        trimBuckets(buckets, from, size);
        const points = chartPoints(buckets, size);
        const values = points.map(([, value]) => value);
        view.charts.push({
          entityId: entity.id,
          name: entity.name,
          unit: entity.unit ?? null,
          deviceClass: entity.deviceClass ?? null,
          value: numericState(entity.state),
          points,
          min: values.length ? Math.min(...values) : null,
          max: values.length ? Math.max(...values) : null,
          from,
          to: now,
        });
      } else {
        view.tiles.push({
          entityId: entity.id,
          name: entity.name,
          domain: entity.domain,
          deviceClass: entity.deviceClass ?? null,
          ...describeEntity(entity),
        });
      }
    }
    return view.charts.length || view.tiles.length ? view : null;
  }

  dispose(): void {
    this.disposed = true;
    if (this.publishTimer) clearTimeout(this.publishTimer);
  }
}

/** Réglages du panneau dans l’administration : lecture et enregistrement. */
export function registerHomePanel(
  app: FastifyInstance,
  panel: HomePanel,
  requireAdmin: (request: FastifyRequest, reply: FastifyReply) => Promise<void>,
) {
  const admin = { preHandler: requireAdmin };
  app.get('/api/admin/home-panel', admin, async () => panel.getSettings());
  app.put('/api/admin/home-panel', admin, async (request, reply) => {
    if (!validSettings(request.body))
      return reply.code(400).send({ error: 'Réglages du panneau Maison invalides.' });
    return panel.setSettings(request.body);
  });
}
