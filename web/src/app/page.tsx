import { AiNow } from "@/components/ai-now";
import { AppHeader } from "@/components/app-header";
import { EventFeed } from "@/components/event-feed";
import { HealthTiles } from "@/components/health-tiles";
import { LivePlayer } from "@/components/live-player";
import { MotionTimeline } from "@/components/motion-timeline";
import { RefreshOnChange } from "@/components/refresh-on-change";
import { readEnv } from "@/lib/env";
import { aiSourceOf, fetchChangeToken, fetchEventSummaries, fetchEvents, isAnalyzed } from "@/lib/events";
import { startOfToday } from "@/lib/format";
import { fetchCameraStatus } from "@/lib/media-status";
import { composePageToken } from "@/lib/page-token";

export const dynamic = "force-dynamic";

const CHANGE_POLL_MS = 10_000;
const MAX_PAGE_AGE_MS = 60_000;
const FEED_LIMIT = 20;
const TODAY_LIMIT = 200;

const HomePage = async () => {
  const cameraPath = readEnv("CAMERA_PATH");
  const apiUrl = readEnv("API_INTERNAL_URL");
  const now = new Date();
  const todayStart = startOfToday(now);

  const [feed, today, camera, eventsToken] = await Promise.all([
    fetchEvents(apiUrl, { cameraId: cameraPath, limit: FEED_LIMIT }),
    fetchEventSummaries(apiUrl, { cameraId: cameraPath, limit: TODAY_LIMIT, since: todayStart }),
    fetchCameraStatus(readEnv("MEDIA_API_URL"), cameraPath),
    fetchChangeToken(apiUrl, cameraPath, todayStart),
  ]);

  const feedEvents = feed.ok ? feed.value : [];
  const todayEvents = today.ok ? today.value : [];
  const latestAnalyzed = feedEvents.find(isAnalyzed) ?? null;

  return (
    <>
      <RefreshOnChange
        url="/changes"
        token={composePageToken(eventsToken.ok ? eventsToken.value : "", camera)}
        renderedAt={now.getTime()}
        pollMs={CHANGE_POLL_MS}
        maxAgeMs={MAX_PAGE_AGE_MS}
      />
      <AppHeader active="live" camera={camera} ai={aiSourceOf(latestAnalyzed, readEnv("ANTHROPIC_MODEL"))} />
      <main className="layout">
        <section className="main-col" aria-label="Câmera ao vivo">
          <LivePlayer
            whepUrl={`/media/${cameraPath}/whep`}
            motionUrl={`/live/${cameraPath}/motion`}
            cameraLabel={`${readEnv("CAMERA_LABEL")} · ${cameraPath}`}
            codec={camera.codec}
          />
          <MotionTimeline events={todayEvents} now={now} />
          <HealthTiles camera={camera} todayEvents={todayEvents} latestAnalyzed={latestAnalyzed} />
        </section>
        <aside className="side-col" aria-label="Leitura da IA e eventos">
          <AiNow event={latestAnalyzed} />
          <EventFeed events={feedEvents} error={feed.ok ? null : feed.error.message} />
        </aside>
      </main>
    </>
  );
};

export default HomePage;
