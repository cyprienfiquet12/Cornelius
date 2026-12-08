/**
 * Fork : panneau « Maison » du miroir. Courbes des capteurs chiffrés (température, humidité…)
 * et état des autres entités Home Assistant choisies dans l’administration.
 */
import { memo, useId, useRef } from 'react';
import type { HomePanelChart, HomePanelTile, HomePanelView } from '../../shared/home-panel';
import { formatValue } from '../../shared/home-panel';
import { useFitItems } from './useFitItems';

const WIDTH = 240;
const HEIGHT = 64;

/** Teinte de la courbe selon ce que mesure le capteur. */
function chartTone(deviceClass: string | null): string {
  if (deviceClass === 'temperature') return 'temperature';
  if (deviceClass === 'humidity' || deviceClass === 'moisture') return 'humidity';
  if (deviceClass === 'carbon_dioxide' || deviceClass === 'volatile_organic_compounds')
    return 'air';
  if (deviceClass === 'power' || deviceClass === 'energy') return 'power';
  return 'other';
}

/** Tracé de la courbe et de l’aire dessous, mis à l’échelle de la période et des valeurs. */
export function sparkline(chart: Pick<HomePanelChart, 'points' | 'from' | 'to' | 'min' | 'max'>): {
  line: string;
  area: string;
} | null {
  if (chart.points.length < 2 || chart.min === null || chart.max === null) return null;
  // Une marge haute et basse : une courbe plate reste lisible au milieu.
  const spread = chart.max - chart.min || 1;
  const low = chart.min - spread * 0.15;
  const high = chart.max + spread * 0.15;
  const span = chart.to - chart.from || 1;
  const coordinates = chart.points.map(([at, value]) => [
    Math.min(WIDTH, Math.max(0, ((at - chart.from) / span) * WIDTH)),
    HEIGHT - ((value - low) / (high - low)) * HEIGHT,
  ]);
  const line = coordinates
    .map(([x, y], index) => `${index ? 'L' : 'M'}${x!.toFixed(1)},${y!.toFixed(1)}`)
    .join(' ');
  const first = coordinates[0]!;
  const last = coordinates[coordinates.length - 1]!;
  const area = `${line} L${last[0]!.toFixed(1)},${HEIGHT} L${first[0]!.toFixed(1)},${HEIGHT} Z`;
  return { line, area };
}

const Chart = memo(function Chart({ chart }: { chart: HomePanelChart }) {
  const gradient = useId();
  const path = sparkline(chart);
  const tone = chartTone(chart.deviceClass);
  return (
    <section className="home-chart" data-tone={tone} aria-label={chart.name}>
      <header className="home-chart-header">
        <h3 className="home-heading">{chart.name}</h3>
        <p className="home-chart-value">
          {chart.value !== null ? formatValue(chart.value, chart.unit) : '—'}
        </p>
      </header>
      {path ? (
        <svg
          className="home-chart-graph"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={path.area} fill={`url(#${gradient})`} />
          <path
            d={path.line}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <p className="home-chart-empty">Historique en cours de lecture…</p>
      )}
      {chart.min !== null && chart.max !== null && (
        <p className="home-chart-range">
          <span>min {formatValue(chart.min, chart.unit)}</span>
          <span>max {formatValue(chart.max, chart.unit)}</span>
        </p>
      )}
    </section>
  );
});

function Tile({ tile }: { tile: HomePanelTile }) {
  return (
    <li
      className="home-tile"
      data-active={tile.active || undefined}
      data-unavailable={tile.unavailable || undefined}
    >
      <span className="home-tile-dot" aria-hidden="true" />
      <span className="home-tile-name">{tile.name}</span>
      <span className="home-tile-state">{tile.label}</span>
    </li>
  );
}

export function HomePanel({ panel }: { panel: HomePanelView }) {
  const box = useRef<HTMLElement>(null);
  // Les pastilles puis les courbes, depuis la fin : rien n’est coupé à mi-hauteur.
  useFitItems(box, '.home-chart, .home-tile');
  return (
    <section ref={box} className="mirror-home" aria-label="La maison">
      {panel.charts.length > 0 && (
        <div className="home-charts" data-count={panel.charts.length}>
          {panel.charts.map((chart) => (
            <Chart key={chart.entityId} chart={chart} />
          ))}
        </div>
      )}
      {panel.tiles.length > 0 && (
        <ul className="home-tiles">
          {panel.tiles.map((tile) => (
            <Tile key={tile.entityId} tile={tile} />
          ))}
        </ul>
      )}
      {panel.offline && (
        <p className="home-status">Home Assistant injoignable : dernières valeurs connues.</p>
      )}
    </section>
  );
}
