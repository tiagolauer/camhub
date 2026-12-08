"use client";

import { useEffect, useRef, useState } from "react";
import { BoxIcon, CameraIcon, ExpandIcon } from "@/components/icons";
import { FindingsOverlay, type FrameSize } from "@/components/motion-boxes";
import type { FrameFindings } from "@/lib/events";
import { formatDate, formatTime } from "@/lib/format";
import { OBJECT_LABEL } from "@/lib/labels";
import { useLiveMotion } from "@/lib/use-live-motion";
import { connectWhep } from "@/lib/whep";

enum PlayerStatus {
  Connecting = "connecting",
  Live = "live",
  Offline = "offline",
}

const STATUS_LABEL: Record<PlayerStatus, string> = {
  [PlayerStatus.Connecting]: "Conectando…",
  [PlayerStatus.Live]: "AO VIVO",
  [PlayerStatus.Offline]: "Sem sinal da câmera, tentando reconectar…",
};

const RETRY_DELAY_MS = 5000;
const CLOCK_TICK_MS = 1000;
const FAILED_CONNECTION_STATE: RTCPeerConnectionState = "failed";
const SNAPSHOT_TYPE = "image/png";

type LivePlayerProps = {
  readonly whepUrl: string;
  readonly motionUrl: string;
  readonly cameraLabel: string;
  readonly codec: string | null;
};

const formatCodec = (codec: string): string => codec.replace(/^H(\d)/, "H.$1");

const describeActivity = ({ boxes, detections }: FrameFindings): string | null => {
  if (detections.length > 0) {
    const labels = [...new Set(detections.map((detection) => OBJECT_LABEL[detection.label]))].join(", ");
    return boxes.length > 0 ? `${labels} em movimento` : `${labels} na imagem`;
  }
  return boxes.length > 0 ? "Movimento detectado" : null;
};

const snapshotFileName = (now: Date): string => `camhub-${now.toISOString().replace(/[:.]/g, "-")}.png`;

export const LivePlayer = ({ whepUrl, motionUrl, cameraLabel, codec }: LivePlayerProps) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState(PlayerStatus.Connecting);
  const [size, setSize] = useState<FrameSize | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [showBoxes, setShowBoxes] = useState(true);

  const isLive = status === PlayerStatus.Live;
  const liveFindings = useLiveMotion(motionUrl, isLive && showBoxes);
  const activity = describeActivity(liveFindings);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let peer: RTCPeerConnection | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const attach = (stream: MediaStream) => {
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    };

    const scheduleRetry = (reason: string) => {
      if (cancelled) {
        return;
      }
      console.warn(`Live stream unavailable, retrying in ${RETRY_DELAY_MS}ms: ${reason}`);
      setStatus(PlayerStatus.Offline);
      retryTimer = setTimeout(connect, RETRY_DELAY_MS);
    };

    const watchForDrop = (connection: RTCPeerConnection) => {
      connection.addEventListener("connectionstatechange", () => {
        if (connection.connectionState !== FAILED_CONNECTION_STATE || peer !== connection) {
          return;
        }
        connection.close();
        peer = null;
        scheduleRetry("peer connection failed");
      });
    };

    const connect = async () => {
      const result = await connectWhep(whepUrl, attach);
      if (cancelled) {
        if (result.ok) {
          result.value.close();
        }
        return;
      }
      if (!result.ok) {
        scheduleRetry(result.error);
        return;
      }
      peer = result.value;
      watchForDrop(result.value);
      setStatus(PlayerStatus.Live);
    };

    connect();

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      peer?.close();
    };
  }, [whepUrl]);

  const updateSize = () => {
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setSize({ width: video.videoWidth, height: video.videoHeight });
    }
  };

  const takeSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }
    context.drawImage(video, 0, 0);
    const link = document.createElement("a");
    link.href = canvas.toDataURL(SNAPSHOT_TYPE);
    link.download = snapshotFileName(new Date());
    link.click();
  };

  const toggleFullscreen = () => {
    const frame = frameRef.current;
    if (!frame) {
      return;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    void frame.requestFullscreen();
  };

  const technical = [size ? `${size.height}p` : null, codec ? formatCodec(codec) : null].filter(Boolean).join(" · ");

  return (
    <div ref={frameRef} className="video-frame">
      <video ref={videoRef} autoPlay muted playsInline onLoadedMetadata={updateSize} onResize={updateSize} />
      {isLive && showBoxes ? <FindingsOverlay findings={liveFindings} size={size ?? undefined} /> : null}

      {isLive ? null : (
        <div className="video-message" role="status" data-status={status}>
          {STATUS_LABEL[status]}
        </div>
      )}

      <div className="video-overlay-top">
        <div className="overlay-group">
          <span className="overlay-pill overlay-strong">
            <span className="dot" data-tone={isLive ? "accent" : "offline"} />
            {isLive ? STATUS_LABEL[PlayerStatus.Live] : "SEM SINAL"}
          </span>
          <span className="overlay-pill">{cameraLabel}</span>
          {isLive && activity ? (
            <span className="overlay-pill overlay-motion" role="status">
              {activity}
            </span>
          ) : null}
        </div>
        {isLive && technical ? <span className="overlay-pill mono">{technical}</span> : null}
      </div>

      <div className="video-overlay-bottom">
        <span className="mono" suppressHydrationWarning>
          {formatDate(now)} · {formatTime(now)}
        </span>
        <div className="overlay-group">
          <button
            type="button"
            className="icon-button"
            aria-label="Mostrar caixas de movimento"
            aria-pressed={showBoxes}
            onClick={() => setShowBoxes((current) => !current)}
          >
            <BoxIcon />
          </button>
          <button type="button" className="icon-button" aria-label="Salvar instantâneo" onClick={takeSnapshot} disabled={!isLive}>
            <CameraIcon />
          </button>
          <button type="button" className="icon-button" aria-label="Tela cheia" onClick={toggleFullscreen}>
            <ExpandIcon />
          </button>
        </div>
      </div>
    </div>
  );
};
