import { isAnalyzed, isIgnored, isRelevant, shortModelName, type CameraEvent, type EventSummary } from "@/lib/events";
import { formatTime } from "@/lib/format";
import type { CameraStatus } from "@/lib/media-status";

type HealthTilesProps = {
  readonly camera: CameraStatus;
  readonly todayEvents: readonly EventSummary[];
  readonly latestAnalyzed: CameraEvent | null;
};

type Tile = {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
};

export const HealthTiles = ({ camera, todayEvents, latestAnalyzed }: HealthTilesProps) => {
  const relevant = todayEvents.filter(isRelevant).length;
  const discarded = todayEvents.filter((event) => isAnalyzed(event) && !isRelevant(event)).length;
  const ignored = todayEvents.filter(isIgnored).length;
  const real = todayEvents.length - ignored;
  const tiles: readonly Tile[] = [
    {
      label: "Câmera",
      value: camera.online ? "Online" : "Offline",
      detail: camera.online ? "gravação contínua · só vídeo" : "sem sinal no MediaMTX",
    },
    {
      label: "Eventos hoje",
      value: String(real),
      detail: `${relevant} relevantes · ${discarded} descartados · ${ignored} disparos ignorados`,
    },
    {
      label: "Última análise",
      value: latestAnalyzed?.analyzedAt ? formatTime(latestAnalyzed.analyzedAt) : "—",
      detail: latestAnalyzed?.analysisModel ? shortModelName(latestAnalyzed.analysisModel) : "modelo de visão",
    },
  ];

  return (
    <div className="tiles">
      {tiles.map((tile) => (
        <div key={tile.label} className="tile">
          <div className="muted small">{tile.label}</div>
          <div className="tile-value">{tile.value}</div>
          <div className="mono faint small">{tile.detail}</div>
        </div>
      ))}
    </div>
  );
};
