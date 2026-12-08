import { EventBadge, LightingBadge, RiskBadge } from "@/components/badges";
import { shortModelName, type CameraEvent, type PersonDetails, type VehicleDetails } from "@/lib/events";
import { formatTime } from "@/lib/format";
import { PENDING_STATUS_LABEL, PROVIDER_LABEL, SKIP_REASON_LABEL } from "@/lib/labels";

const statusText = (event: CameraEvent): string | null => {
  if (event.skipReason) {
    return SKIP_REASON_LABEL[event.skipReason];
  }
  return event.analysisStatus === "done" ? event.description : PENDING_STATUS_LABEL[event.analysisStatus];
};

const analysisSourceLine = (event: CameraEvent): string => {
  const source = event.analysisProvider ? `Análise ${PROVIDER_LABEL[event.analysisProvider]}` : "Análise";
  const model = event.analysisModel ? ` · ${shortModelName(event.analysisModel)}` : "";
  const time = event.analyzedAt ? ` às ${formatTime(event.analyzedAt)}` : "";
  return `${source}${model}${time}`;
};

type Fact = {
  readonly label: string;
  readonly value: string | null;
};

const Facts = ({ facts }: { readonly facts: readonly Fact[] }) => (
  <dl className="facts">
    {facts
      .filter((fact) => fact.value)
      .map((fact) => (
        <div key={fact.label} className="fact">
          <dt>{fact.label}</dt>
          <dd>{fact.value}</dd>
        </div>
      ))}
  </dl>
);

const personFacts = (person: PersonDetails): readonly Fact[] => [
  { label: "Onde", value: person.position },
  { label: "Roupa", value: person.clothing },
  { label: "Carregando", value: person.carrying },
  { label: "Ação", value: person.action },
  { label: "Movimento", value: person.movement },
];

const vehicleFacts = (vehicle: VehicleDetails): readonly Fact[] => [
  { label: "Tipo", value: vehicle.kind },
  { label: "Cor", value: vehicle.color },
  { label: "Movimento", value: vehicle.movement },
  { label: "Placa (leitura da IA, confira na imagem)", value: vehicle.plate },
];

export const AnalysisPanel = ({ event }: { readonly event: CameraEvent }) => {
  if (event.analysisStatus !== "done" || !event.details) {
    return (
      <section className="card">
        <EventBadge event={event} />
        <p className="ai-now-text muted">{statusText(event)}</p>
      </section>
    );
  }

  const { details } = event;

  return (
    <>
      <section className="card" aria-label="Resumo da análise">
        <div className="badge-row">
          {event.riskLevel ? <RiskBadge level={event.riskLevel} /> : null}
          <EventBadge event={event} />
          <LightingBadge lighting={details.lighting} />
        </div>
        <p className="ai-now-text">{event.description}</p>
        <div className="reason">
          <div className="muted small">Por que esse nível de risco</div>
          <div>{details.riskReason}</div>
        </div>
        <div className="mono faint small">{analysisSourceLine(event)}</div>
      </section>

      {details.persons.map((person, index) => (
        <section key={`person-${index}`} className="card" aria-label={`Pessoa ${index + 1}`}>
          <h2 className="card-title">Pessoa {index + 1}</h2>
          <Facts facts={personFacts(person)} />
        </section>
      ))}

      {details.vehicles.map((vehicle, index) => (
        <section key={`vehicle-${index}`} className="card" aria-label={`Veículo ${index + 1}`}>
          <h2 className="card-title">Veículo {index + 1}</h2>
          <Facts facts={vehicleFacts(vehicle)} />
        </section>
      ))}

      {details.animals.length > 0 ? (
        <section className="card" aria-labelledby="animals-title">
          <h2 id="animals-title" className="card-title">
            Animais
          </h2>
          <Facts facts={details.animals.map((animal) => ({ label: animal.kind, value: animal.action }))} />
        </section>
      ) : null}

      <section className="card" aria-label="Contagem e objetos">
        <div className="badge-row">
          <span className="chip">{details.persons.length} pessoas</span>
          <span className="chip">{details.vehicles.length} veículos</span>
          <span className="chip">{details.animals.length} animais</span>
          {details.objects.map((object) => (
            <span key={object} className="chip">
              {object}
            </span>
          ))}
        </div>
      </section>

      {details.timeline.length > 0 ? (
        <section className="card" aria-labelledby="steps-title">
          <h2 id="steps-title" className="card-title">
            Quadro a quadro
          </h2>
          <ol className="steps">
            {details.timeline.map((step, index) => (
              <li key={`step-${index}`}>
                <span className="mono faint small">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
};
