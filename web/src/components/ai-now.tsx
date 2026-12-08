import { SparkleIcon } from "@/components/icons";
import type { CameraEvent } from "@/lib/events";
import { formatTime } from "@/lib/format";
import { LIGHTING_LABEL } from "@/lib/labels";

type AiNowProps = {
  readonly event: CameraEvent | null;
};

export const AiNow = ({ event }: AiNowProps) => (
  <section className="card ai-now" aria-labelledby="ai-now-title">
    <h2 id="ai-now-title" className="eyebrow">
      <SparkleIcon size={16} />
      Última leitura da IA
    </h2>
    {event ? (
      <>
        <p className="ai-now-text">{event.description}</p>
        <div className="mono faint small">
          {formatTime(event.occurredAt)}
          {event.details ? ` · ${LIGHTING_LABEL[event.details.lighting]}` : null}
        </div>
      </>
    ) : (
      <p className="ai-now-text muted">Nenhum evento analisado ainda.</p>
    )}
  </section>
);
