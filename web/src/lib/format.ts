import type { CameraEvent } from "./events";

export const TIME_ZONE = "America/Sao_Paulo";
const SAO_PAULO_OFFSET = "-03:00";

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: TIME_ZONE,
});

const clockFormatter = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: TIME_ZONE,
});

const isoDayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });

const percentFormatter = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const formatTime = (value: string | Date): string => timeFormatter.format(new Date(value));

export const formatClock = (value: string | Date): string => clockFormatter.format(new Date(value));

export const formatDate = (value: string | Date): string => dateFormatter.format(new Date(value));

export const formatPercent = (value: number): string => percentFormatter.format(value);

export const startOfToday = (now: Date): Date =>
  new Date(`${isoDayFormatter.format(now)}T00:00:00${SAO_PAULO_OFFSET}`);

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

export const describeCounts = (event: CameraEvent): string =>
  [
    plural(event.people ?? 0, "pessoa", "pessoas"),
    plural(event.vehicles ?? 0, "veículo", "veículos"),
    plural(event.details?.animals.length ?? 0, "animal", "animais"),
  ].join(" · ");
