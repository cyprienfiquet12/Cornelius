import assert from 'node:assert/strict';
import test from 'node:test';
import type { HomeAssistantEntity } from '../shared/home-assistant.js';
import {
  HOME_PANEL_MAX_CHARTS,
  bucketSize,
  bucketsFromHistory,
  chartPoints,
  chartable,
  describeEntity,
  formatValue,
} from '../shared/home-panel.js';
import { HomePanel, type HomePanelSource } from '../server/home-panel.js';
import { openDatabase } from '../server/storage.js';
import { isHidden } from '../shared/fork.js';
import { ambientProfile } from '../shared/ambient.js';
import type { MirrorState } from '../shared/types.js';

const HOUR = 3_600_000;

function entity(partial: Partial<HomeAssistantEntity> & { id: string }): HomeAssistantEntity {
  return {
    name: partial.id,
    aliases: [],
    domain: partial.id.split('.')[0] as HomeAssistantEntity['domain'],
    state: 'off',
    brightness: false,
    brightnessPct: null,
    observedAt: null,
    ...partial,
  };
}

test('historique compact : moyenne par case, valeurs indisponibles ignorées', () => {
  const from = 10 * HOUR;
  const size = bucketSize(24);
  const raw = {
    'sensor.salon': [
      // État de début de période, antérieur : compté au début.
      { s: '20', lu: (from - HOUR) / 1000 },
      { s: '22', lu: (from + 1000) / 1000 },
      { s: 'unavailable', lu: (from + 2000) / 1000 },
      { s: '25', lu: (from + 2 * HOUR) / 1000 },
    ],
  };
  const points = chartPoints(bucketsFromHistory(raw, 'sensor.salon', from, size), size);
  assert.equal(points.length, 2);
  assert.equal(points[0]![1], 21);
  assert.equal(points[1]![1], 25);
  assert.ok(points[0]![0] < points[1]![0]);
  assert.equal(bucketsFromHistory({}, 'sensor.salon', from, size).size, 0);
});

test('états en mots : lumière, porte, serrure, indisponible, capteur chiffré', () => {
  assert.equal(
    describeEntity(entity({ id: 'light.salon', state: 'on', brightnessPct: 40 })).label,
    'Allumée · 40 %',
  );
  const door = describeEntity(
    entity({ id: 'binary_sensor.porte', state: 'on', deviceClass: 'door' }),
  );
  assert.deepEqual(door, { label: 'Ouvert', active: true, unavailable: false });
  assert.equal(describeEntity(entity({ id: 'lock.entree', state: 'locked' })).label, 'Verrouillée');
  assert.equal(
    describeEntity(entity({ id: 'switch.prise', state: 'unavailable' })).unavailable,
    true,
  );
  assert.equal(
    describeEntity(entity({ id: 'sensor.temp', state: '21.54', unit: '°C' })).label,
    '21,5 °C',
  );
  assert.equal(formatValue(54, '%'), '54 %');
  assert.equal(chartable(entity({ id: 'sensor.temp', state: '21.5' })), true);
  assert.equal(chartable(entity({ id: 'sensor.meteo', state: 'pluie' })), false);
  assert.equal(chartable(entity({ id: 'switch.prise', state: '1' })), false);
});

test('panneau : historique lu, état en direct ajouté, réglages bornés et conservés', async () => {
  const db = openDatabase(':memory:');
  let now = 100 * HOUR;
  const states = new Map<string, HomeAssistantEntity>([
    [
      'sensor.salon',
      entity({
        id: 'sensor.salon',
        name: 'Salon',
        state: '21',
        unit: '°C',
        deviceClass: 'temperature',
      }),
    ],
    ['light.cuisine', entity({ id: 'light.cuisine', name: 'Cuisine', state: 'on' })],
  ]);
  const requests: string[][] = [];
  const source: HomePanelSource = {
    entityState: (id) => states.get(id) ?? null,
    isConnected: () => true,
    history: async (ids) => {
      requests.push(ids);
      return { 'sensor.salon': [{ s: '19', lu: (now - 5 * HOUR) / 1000 }] };
    },
  };
  let published = 0;
  const panel = new HomePanel(
    db,
    source,
    () => published++,
    () => now,
  );
  assert.equal(panel.view(), null, 'désactivé par défaut');

  const entries = [
    { entityId: 'sensor.salon', mode: 'chart' as const },
    { entityId: 'light.cuisine', mode: 'tile' as const },
    { entityId: 'light.cuisine', mode: 'chart' as const },
    ...Array.from({ length: HOME_PANEL_MAX_CHARTS + 2 }, (_, index) => ({
      entityId: `sensor.autre_${index}`,
      mode: 'chart' as const,
    })),
  ];
  const saved = panel.setSettings({ enabled: true, hours: 24, entries });
  // Doublon retiré, courbes limitées.
  assert.equal(saved.entries.filter((entry) => entry.entityId === 'light.cuisine').length, 1);
  assert.equal(
    saved.entries.filter((entry) => entry.mode === 'chart').length,
    HOME_PANEL_MAX_CHARTS,
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(requests.length, 1);

  let view = panel.view()!;
  assert.equal(view.charts.length, 1, 'entités inconnues de Home Assistant écartées');
  assert.equal(view.charts[0]!.value, 21);
  assert.equal(view.charts[0]!.points.length, 1);
  assert.deepEqual(
    view.tiles.map((tile) => [tile.name, tile.label, tile.active]),
    [['Cuisine', 'Allumée', true]],
  );

  now += HOUR;
  const update = {
    ...states.get('sensor.salon')!,
    state: '23',
    observedAt: new Date(now).toISOString(),
  };
  states.set('sensor.salon', update);
  panel.stateChanged(update);
  view = panel.view()!;
  assert.equal(view.charts[0]!.points.length, 2);
  assert.equal(view.charts[0]!.max, 23);
  assert.equal(view.charts[0]!.min, 19);

  // Réglages relus de la base au redémarrage.
  const again = new HomePanel(
    db,
    source,
    () => {},
    () => now,
  );
  assert.deepEqual(again.getSettings(), saved);
  panel.dispose();
  again.dispose();
  assert.ok(published > 0);
});

test('fork : fonctions abandonnées masquées, celles qu’on garde visibles', () => {
  for (const feature of ['transit', 'mail', 'image-generation', 'vision', 'agents', 'memory'])
    assert.equal(isHidden(feature), true, feature);
  for (const feature of ['weather', 'alarms', 'home-assistant', 'clock'])
    assert.equal(isHidden(feature), false, feature);
});

test('fork : informations du foyer affichées sans personne, celles d’une personne réservées', () => {
  const state = (presence: Partial<MirrorState['presence']>, connected = true) =>
    ({
      browserConnected: connected,
      privacyMode: false,
      activeProfile: { id: 'camille' },
      presence: { health: 'ok', state: 'present', peopleCount: 1, people: [], ...presence },
    }) as unknown as MirrorState;
  const absent = state({ state: 'absent', peopleCount: 0 });
  assert.equal(ambientProfile(absent, true), null);
  assert.equal(ambientProfile(absent, false), undefined);
  assert.equal(ambientProfile(state({ health: 'stale' } as never), true), null);
  // Sans page du miroir ouverte, rien n’est collecté.
  assert.equal(ambientProfile(state({}, false), true), undefined);
  // La personne reconnue garde ses informations à elle.
  const present = state({ people: [{ profileId: 'camille' }] } as never);
  assert.equal(ambientProfile(present, true), 'camille');
});
