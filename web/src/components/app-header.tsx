import Link from "next/link";
import { BrandMark, SparkleIcon } from "@/components/icons";
import { shortModelName, type AiSource } from "@/lib/events";
import { PROVIDER_LABEL } from "@/lib/labels";
import type { CameraStatus } from "@/lib/media-status";

type Section = "live" | "events";

type AppHeaderProps = {
  readonly active: Section;
  readonly camera: CameraStatus;
  readonly ai: AiSource;
};

const currentIf = (active: Section, section: Section) => (active === section ? "page" : undefined);

export const AppHeader = ({ active, camera, ai }: AppHeaderProps) => (
  <header className="app-header">
    <div className="header-start">
      <Link href="/" className="brand">
        <BrandMark />
        <span>camhub</span>
      </Link>
      <nav aria-label="Principal" className="nav">
        <Link href="/" aria-current={currentIf(active, "live")}>
          Ao vivo
        </Link>
        <Link href="/#eventos" aria-current={currentIf(active, "events")}>
          Eventos
        </Link>
      </nav>
    </div>
    <div className="status-pills">
      <span className="pill">
        <span className="dot" data-tone={camera.online ? "online" : "offline"} />
        {camera.online ? "Câmera online" : "Câmera offline"}
      </span>
      {camera.online ? (
        <span className="pill">
          <span className="dot" data-tone="recording" />
          Gravando
        </span>
      ) : null}
      <span className="pill" title="Modelo que fez a análise mais recente">
        <SparkleIcon />
        IA {PROVIDER_LABEL[ai.provider]}
        <span className="mono faint">{shortModelName(ai.model)}</span>
      </span>
    </div>
  </header>
);
