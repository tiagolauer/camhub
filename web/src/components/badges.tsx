import type { CameraEvent, Lighting, RiskLevel } from "@/lib/events";
import { LIGHTING_LABEL, PENDING_STATUS_LABEL, RISK_LABEL } from "@/lib/labels";

export const RiskBadge = ({ level }: { readonly level: RiskLevel }) => (
  <span className="badge" data-risk={level}>
    {RISK_LABEL[level]}
  </span>
);

export const LightingBadge = ({ lighting }: { readonly lighting: Lighting }) => (
  <span className="badge">{LIGHTING_LABEL[lighting]}</span>
);

export const EventBadge = ({ event }: { readonly event: CameraEvent }) => {
  if (event.analysisStatus !== "done") {
    return (
      <span className="badge" data-status={event.analysisStatus}>
        {PENDING_STATUS_LABEL[event.analysisStatus]}
      </span>
    );
  }

  return (
    <span className="badge" data-relevant={event.relevant === true}>
      {event.relevant ? "Relevante" : "Descartado"}
    </span>
  );
};
