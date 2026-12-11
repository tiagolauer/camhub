import { isIgnored, isRelevant, type CameraEvent, type EventSummary } from "@/lib/events";
import { formatClock, formatTime } from "@/lib/format";

const WINDOW_MINUTES = 15;
const TICK_MINUTES = 5;
const MINUTE_MS = 60_000;
const PERCENT = 100;

type MotionTimelineProps = {
  readonly events: readonly EventSummary[];
  readonly now: Date;
};

export const MotionTimeline = ({ events, now }: MotionTimelineProps) => {
  const end = now.getTime();
  const start = end - WINDOW_MINUTES * MINUTE_MS;
  const markers = events
    .filter((event) => !isIgnored(event))
    .map((event) => ({ event, at: new Date(event.occurredAt).getTime() }))
    .filter(({ at }) => at >= start && at <= end)
    .map(({ event, at }) => ({
      id: event.id,
      left: `${(((at - start) / (end - start)) * PERCENT).toFixed(2)}%`,
      relevant: isRelevant(event),
      label: `${formatTime(event.occurredAt)} · ${isRelevant(event) ? "relevante" : "descartado ou pendente"}`,
    }));
  const ticks = [0, TICK_MINUTES, TICK_MINUTES * 2].map((minutes) => formatClock(new Date(start + minutes * MINUTE_MS)));

  return (
    <section className="card timeline" aria-labelledby="timeline-title">
      <div className="card-head">
        <h2 id="timeline-title" className="card-title">
          Movimento nos últimos {WINDOW_MINUTES} minutos
        </h2>
        <span className="muted small">Cada marca é um evento analisado pela IA</span>
      </div>
      <div className="timeline-track">
        {markers.length === 0 ? <span className="timeline-empty">Sem movimento</span> : null}
        {markers.map((marker) => (
          <span
            key={marker.id}
            className="timeline-marker"
            data-relevant={marker.relevant}
            style={{ left: marker.left }}
            title={marker.label}
          />
        ))}
        <span className="timeline-now" />
      </div>
      <div className="timeline-axis mono">
        {ticks.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
        <span>agora</span>
      </div>
      <div className="legend">
        <span>
          <span className="legend-swatch" data-relevant="true" />
          Relevante
        </span>
        <span>
          <span className="legend-swatch" data-relevant="false" />
          Descartado pela IA
        </span>
      </div>
    </section>
  );
};
