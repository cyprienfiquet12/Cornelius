/**
 * Fork : réglages du panneau « Maison » du miroir. Chaque entité Home Assistant peut s’y
 * afficher en courbe (capteurs chiffrés : température, humidité…) ou en pastille (lumières,
 * portes, prises, volets…).
 */
import { useCallback, useMemo, useState } from 'react';
import type { HomeAssistantEntity, HomeAssistantView } from '../../../shared/home-assistant';
import {
  HOME_PANEL_HOURS,
  HOME_PANEL_MAX_CHARTS,
  HOME_PANEL_MAX_TILES,
  chartable,
  describeEntity,
  type HomePanelMode,
  type HomePanelSettings as Settings,
} from '../../../shared/home-panel';
import { api } from '../../api';
import type { RunAction } from './types';
import { useAdminResource } from './useAdminResource';
import { ResourceState } from './shared';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { NativeSelect, NativeSelectOption } from '../ui/native-select';
import { Switch } from '../ui/switch';

type Loaded = { settings: Settings; home: HomeAssistantView };

const domainOrder = ['sensor', 'binary_sensor', 'climate', 'light', 'switch', 'cover', 'lock'];

export function HomePanelSettings({ run }: { run: RunAction }) {
  const load = useCallback(
    async (): Promise<Loaded> => ({
      settings: await api.homePanel(),
      home: await api.homeAssistant(),
    }),
    [],
  );
  const resource = useAdminResource(load);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Panneau Maison</CardTitle>
        <CardDescription>
          Les courbes et l’état des appareils Home Assistant, affichés en permanence sur le miroir :{' '}
          {HOME_PANEL_MAX_CHARTS} courbes et {HOME_PANEL_MAX_TILES} pastilles au plus.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ResourceState resource={resource} loadingLabel="Lecture des appareils…">
          {(data) => (
            <Editor
              key={JSON.stringify(data.settings)}
              loaded={data}
              run={run}
              onSaved={() => void resource.reload()}
            />
          )}
        </ResourceState>
      </CardContent>
    </Card>
  );
}

function Editor({ loaded, run, onSaved }: { loaded: Loaded; run: RunAction; onSaved: () => void }) {
  const [settings, setSettings] = useState<Settings>(loaded.settings);
  const [search, setSearch] = useState('');
  const dirty = JSON.stringify(settings) !== JSON.stringify(loaded.settings);
  const entities = useMemo(
    () =>
      [...loaded.home.entities]
        .filter((entity) => entity.domain !== 'script' && entity.domain !== 'scene')
        .sort(
          (a, b) =>
            (domainOrder.indexOf(a.domain) + 1 || 99) - (domainOrder.indexOf(b.domain) + 1 || 99) ||
            a.name.localeCompare(b.name, 'fr'),
        ),
    [loaded.home.entities],
  );
  const modeOf = (id: string): HomePanelMode | 'none' =>
    settings.entries.find((entry) => entry.entityId === id)?.mode ?? 'none';
  const charts = settings.entries.filter((entry) => entry.mode === 'chart').length;
  const tiles = settings.entries.length - charts;
  const setMode = (entity: HomeAssistantEntity, mode: HomePanelMode | 'none') =>
    setSettings((current) => {
      const others = current.entries.filter((entry) => entry.entityId !== entity.id);
      const at = current.entries.findIndex((entry) => entry.entityId === entity.id);
      if (mode === 'none') return { ...current, entries: others };
      const entry = { entityId: entity.id, mode };
      // Garde sa place s’il était déjà affiché ; sinon, à la fin.
      const entries = at < 0 ? [...others, entry] : others.toSpliced(at, 0, entry);
      return { ...current, entries };
    });
  if (!loaded.home.url)
    return (
      <p className="text-sm text-muted-foreground">
        Connectez d’abord Home Assistant dans Modules → Home Assistant.
      </p>
    );
  const term = search.trim().toLocaleLowerCase('fr');
  const shown = entities.filter(
    (entity) =>
      modeOf(entity.id) !== 'none' ||
      !term ||
      entity.name.toLocaleLowerCase('fr').includes(term) ||
      entity.id.includes(term),
  );
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-md border p-3">
        <Switch
          id="home-panel-enabled"
          checked={settings.enabled}
          onCheckedChange={(enabled) => setSettings((current) => ({ ...current, enabled }))}
        />
        <div className="space-y-1">
          <Label htmlFor="home-panel-enabled">Afficher le panneau sur le miroir</Label>
          <p className="text-xs text-muted-foreground">
            À droite de l’orbe en paysage, dessous en portrait. Il laisse la place aux cartes d’une
            conversation.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor="home-panel-hours">Durée des courbes</Label>
        <NativeSelect
          id="home-panel-hours"
          value={settings.hours}
          onChange={(event) =>
            setSettings((current) => ({ ...current, hours: Number(event.target.value) }))
          }
        >
          {HOME_PANEL_HOURS.map((hours) => (
            <NativeSelectOption key={hours} value={hours}>
              {hours} heures
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <span className="text-xs text-muted-foreground">
          {charts}/{HOME_PANEL_MAX_CHARTS} courbes · {tiles}/{HOME_PANEL_MAX_TILES} pastilles
        </span>
      </div>
      <div className="space-y-2">
        <Label htmlFor="home-panel-search">Appareils</Label>
        <Input
          id="home-panel-search"
          type="search"
          placeholder="Chercher : salon, température…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ul className="max-h-[28rem] divide-y overflow-y-auto rounded-md border">
          {shown.map((entity) => {
            const mode = modeOf(entity.id);
            const canChart = chartable(entity);
            const fullCharts = mode !== 'chart' && charts >= HOME_PANEL_MAX_CHARTS;
            const fullTiles = mode !== 'tile' && tiles >= HOME_PANEL_MAX_TILES;
            return (
              <li key={entity.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-[1_1_14rem]">
                  <p className="truncate text-sm">{entity.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {entity.id} · {describeEntity(entity).label}
                  </p>
                </div>
                <NativeSelect
                  size="sm"
                  aria-label={`Affichage de ${entity.name}`}
                  value={mode}
                  onChange={(event) =>
                    setMode(entity, event.target.value as HomePanelMode | 'none')
                  }
                >
                  <NativeSelectOption value="none">Non affiché</NativeSelectOption>
                  <NativeSelectOption value="tile" disabled={fullTiles}>
                    Pastille
                  </NativeSelectOption>
                  {canChart && (
                    <NativeSelectOption value="chart" disabled={fullCharts}>
                      Courbe
                    </NativeSelectOption>
                  )}
                </NativeSelect>
              </li>
            );
          })}
          {shown.length === 0 && (
            <li className="px-3 py-4 text-sm text-muted-foreground">
              Aucun appareil ne correspond.
            </li>
          )}
        </ul>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={!dirty}
          onClick={() =>
            void run('Panneau Maison enregistré.', () => api.saveHomePanel(settings)).then(
              (done) => done && onSaved(),
            )
          }
        >
          Enregistrer
        </Button>
        {dirty && (
          <Button variant="outline" onClick={() => setSettings(loaded.settings)}>
            Annuler
          </Button>
        )}
      </div>
    </div>
  );
}
