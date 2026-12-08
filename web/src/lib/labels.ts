import type { AnalysisProvider, AnalysisStatus, Lighting, ObjectLabel, RiskLevel, SkipReason } from "./events";

export const OBJECT_LABEL: Record<ObjectLabel, string> = {
  person: "Pessoa",
  bicycle: "Bicicleta",
  car: "Carro",
  motorcycle: "Moto",
  bus: "Ônibus",
  truck: "Caminhão",
  bird: "Pássaro",
  cat: "Gato",
  dog: "Cachorro",
  horse: "Cavalo",
  sheep: "Ovelha",
  cow: "Vaca",
};

export const SKIP_REASON_LABEL: Record<SkipReason, string> = {
  no_motion: "Sem movimento real na gravação. A IA não foi acionada.",
};

export const PROVIDER_LABEL: Record<AnalysisProvider, string> = {
  openai: "nuvem",
  local: "local",
  anthropic: "Claude",
};

export const RISK_LABEL: Record<RiskLevel, string> = {
  none: "Sem risco",
  low: "Risco baixo",
  medium: "Risco médio",
  high: "Risco alto",
};

export const LIGHTING_LABEL: Record<Lighting, string> = {
  day: "Dia",
  night: "Noite",
  infrared: "Visão noturna (IR)",
  artificial: "Luz artificial",
};

export const PENDING_STATUS_LABEL: Record<Exclude<AnalysisStatus, "done">, string> = {
  pending: "Analisando…",
  failed: "Análise falhou",
  skipped: "Ignorado",
};
