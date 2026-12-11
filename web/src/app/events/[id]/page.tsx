import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisPanel } from "@/components/analysis-panel";
import { AppHeader } from "@/components/app-header";
import { CopyButton } from "@/components/copy-button";
import { FrameViewer } from "@/components/frame-viewer";
import { ArrowLeftIcon, PlayIcon } from "@/components/icons";
import { frameCaptions } from "@/lib/captions";
import { readEnv } from "@/lib/env";
import { aiSourceOf, fetchEvent, findingsAt, isAnalyzed, type CameraEvent, type FrameFindings } from "@/lib/events";
import { formatDate, formatPercent, formatTime } from "@/lib/format";
import { fetchCameraStatus } from "@/lib/media-status";
import { countFrames, EVENT_ID_PATTERN, hasCover } from "@/lib/snapshots";

export const dynamic = "force-dynamic";

const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;
const RECORDING_LEAD_MS = 5000;
const RECORDING_SECONDS = 20;

type EventPageProps = {
  readonly params: Promise<{ id: string }>;
};

const frameSources = (event: CameraEvent, frameCount: number, coverExists: boolean): string[] => {
  if (frameCount > 0) {
    return Array.from({ length: frameCount }, (_, index) => `/snapshots/${event.id}?frame=${index}`);
  }
  return isAnalyzed(event) && coverExists ? [`/snapshots/${event.id}`] : [];
};

const frameFindings = (event: CameraEvent, frameCount: number): FrameFindings[] =>
  Array.from({ length: frameCount }, (_, index) => findingsAt(event, index));

const recordingUrl = (event: CameraEvent): string => {
  const start = new Date(new Date(event.occurredAt).getTime() - RECORDING_LEAD_MS).toISOString();
  const query = new URLSearchParams({ start, duration: String(RECORDING_SECONDS) });
  return `/recordings/${event.cameraId}?${query.toString()}`;
};

const EventPage = async ({ params }: EventPageProps) => {
  const { id } = await params;
  if (!EVENT_ID_PATTERN.test(id)) {
    notFound();
  }

  const snapshotsDir = readEnv("SNAPSHOTS_DIR");
  const [result, camera, frameCount, coverExists] = await Promise.all([
    fetchEvent(readEnv("API_INTERNAL_URL"), id),
    fetchCameraStatus(readEnv("MEDIA_API_URL"), readEnv("CAMERA_PATH")),
    countFrames(snapshotsDir, id),
    hasCover(snapshotsDir, id),
  ]);

  if (!result.ok) {
    if (result.error.status === HTTP_NOT_FOUND || result.error.status === HTTP_BAD_REQUEST) {
      notFound();
    }
    throw new Error(`Failed to load event ${id}: ${result.error.message}`);
  }

  const event = result.value;

  return (
    <>
      <AppHeader active="events" camera={camera} ai={aiSourceOf(event, readEnv("ANTHROPIC_MODEL"))} />
      <main className="page">
        <div className="detail-head">
          <div>
            <Link href="/" className="back-link">
              <ArrowLeftIcon />
              Voltar ao vivo
            </Link>
            <h1 className="detail-title">Evento às {formatTime(event.occurredAt)}</h1>
            <div className="mono muted small">
              {readEnv("CAMERA_LABEL")} · {event.cameraId} · {formatDate(event.occurredAt)} · movimento{" "}
              {formatPercent(event.score)}
            </div>
          </div>
          <div className="actions">
            {event.description ? <CopyButton text={event.description} /> : null}
            <a href={recordingUrl(event)} target="_blank" rel="noreferrer" className="button button-primary">
              <PlayIcon />
              Ver gravação
            </a>
          </div>
        </div>

        <div className="detail-layout">
          <section className="main-col" aria-label="Quadros do evento">
            <FrameViewer
              sources={frameSources(event, frameCount, coverExists)}
              captions={frameCaptions(event.details?.timeline ?? [], event.description)}
              findings={frameFindings(event, frameCount)}
            />
          </section>
          <aside className="side-col" aria-label="Análise da IA">
            <AnalysisPanel event={event} />
          </aside>
        </div>
      </main>
    </>
  );
};

export default EventPage;
