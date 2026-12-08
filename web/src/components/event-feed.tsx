"use client";

import Link from "next/link";
import { useState } from "react";
import { EventBadge } from "@/components/badges";
import { ArrowRightIcon } from "@/components/icons";
import { BoxFit, FindingsOverlay } from "@/components/motion-boxes";
import {
  coverFindings,
  detectedLabels,
  hasSnapshots,
  isAnalyzed,
  isIgnored,
  isRelevant,
  type CameraEvent,
} from "@/lib/events";
import { describeCounts, formatPercent, formatTime } from "@/lib/format";
import { OBJECT_LABEL, PENDING_STATUS_LABEL, SKIP_REASON_LABEL } from "@/lib/labels";

enum Filter {
  All = "all",
  Relevant = "relevant",
  Ignored = "ignored",
}

type EventFeedProps = {
  readonly events: readonly CameraEvent[];
  readonly error: string | null;
};

const EMPTY_MESSAGE: Record<Filter, string> = {
  [Filter.All]: "Nenhum evento com movimento real ainda.",
  [Filter.Relevant]: "Nenhum evento relevante.",
  [Filter.Ignored]: "Nenhum disparo ignorado.",
};

const describe = (event: CameraEvent): string => {
  if (event.skipReason) {
    return SKIP_REASON_LABEL[event.skipReason];
  }
  return event.analysisStatus === "done" ? (event.description ?? "") : PENDING_STATUS_LABEL[event.analysisStatus];
};

export const EventFeed = ({ events, error }: EventFeedProps) => {
  const [filter, setFilter] = useState(Filter.All);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const byFilter: Record<Filter, readonly CameraEvent[]> = {
    [Filter.All]: events.filter((event) => !isIgnored(event)),
    [Filter.Relevant]: events.filter(isRelevant),
    [Filter.Ignored]: events.filter(isIgnored),
  };
  const visible = byFilter[filter];
  const selected = visible.find((event) => event.id === selectedId) ?? visible[0] ?? null;

  const filterButton = (value: Filter, label: string) => (
    <button type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
      {label} <span className="mono">{byFilter[value].length}</span>
    </button>
  );

  return (
    <section id="eventos" className="card feed" aria-labelledby="feed-title">
      <div className="card-head feed-head">
        <h2 id="feed-title" className="card-title">
          Eventos
        </h2>
        <div role="group" aria-label="Filtrar eventos" className="segmented">
          {filterButton(Filter.All, "Todos")}
          {filterButton(Filter.Relevant, "Relevantes")}
          {filterButton(Filter.Ignored, "Ignorados")}
        </div>
      </div>

      {error ? <p className="feed-empty">API indisponível: {error}</p> : null}
      {!error && visible.length === 0 ? <p className="feed-empty">{EMPTY_MESSAGE[filter]}</p> : null}

      <ul className="feed-list">
        {visible.map((event) => {
          const labels = detectedLabels(event);
          return (
            <li key={event.id}>
              <button
                type="button"
                className="feed-item"
                aria-pressed={event.id === selected?.id}
                onClick={() => setSelectedId(event.id)}
              >
                {hasSnapshots(event) ? (
                  <span className="thumb">
                    <img src={`/snapshots/${event.id}`} alt="" loading="lazy" />
                    <FindingsOverlay findings={coverFindings(event)} fit={BoxFit.Cover} showLabels={false} />
                  </span>
                ) : (
                  <span className="thumb thumb-empty" aria-hidden="true" />
                )}
                <span className="feed-body">
                  <span className="feed-meta">
                    <time className="mono" dateTime={event.occurredAt}>
                      {formatTime(event.occurredAt)}
                    </time>
                    <EventBadge event={event} />
                    {labels.map((label) => (
                      <span key={label} className="badge" data-object="true">
                        {OBJECT_LABEL[label]}
                      </span>
                    ))}
                    <span className="mono faint small">mov. {formatPercent(event.score)}</span>
                  </span>
                  <span className="feed-text">{describe(event)}</span>
                  {isAnalyzed(event) ? <span className="muted small">{describeCounts(event)}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {selected ? (
        <div className="feed-foot">
          <Link href={`/events/${selected.id}`} className="button button-block">
            Abrir evento selecionado
            <ArrowRightIcon />
          </Link>
        </div>
      ) : null}
    </section>
  );
};
