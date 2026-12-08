"use client";

import { useState, type SyntheticEvent } from "react";
import { BoxIcon } from "@/components/icons";
import { BoxFit, FindingsOverlay, type FrameSize } from "@/components/motion-boxes";
import type { FrameFindings } from "@/lib/events";

type FrameViewerProps = {
  readonly sources: readonly string[];
  readonly captions: readonly (string | null)[];
  readonly findings: readonly FrameFindings[];
};

const NO_FINDINGS: FrameFindings = { boxes: [], detections: [] };

export const FrameViewer = ({ sources, captions, findings }: FrameViewerProps) => {
  const [selected, setSelected] = useState(Math.floor(sources.length / 2));
  const [size, setSize] = useState<FrameSize | undefined>(undefined);
  const [showBoxes, setShowBoxes] = useState(true);

  if (sources.length === 0) {
    return <div className="frame-main frame-missing">Sem imagem para este evento.</div>;
  }

  const total = sources.length;
  const hasFindings = findings.some((frame) => frame.boxes.length > 0 || frame.detections.length > 0);
  const findingsAt = (index: number) => (showBoxes ? (findings[index] ?? NO_FINDINGS) : NO_FINDINGS);

  const updateSize = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    if (image.naturalWidth > 0 && image.naturalHeight > 0) {
      setSize({ width: image.naturalWidth, height: image.naturalHeight });
    }
  };

  return (
    <div className="frame-viewer">
      <div className="frame-main">
        <img src={sources[selected]} alt={captions[selected] ?? `Quadro ${selected + 1} de ${total}`} onLoad={updateSize} />
        <FindingsOverlay findings={findingsAt(selected)} size={size} />
        {total > 1 ? (
          <span className="overlay-pill mono frame-counter">
            Quadro {selected + 1} de {total}
          </span>
        ) : null}
        {hasFindings ? (
          <button
            type="button"
            className="overlay-pill frame-toggle"
            aria-pressed={showBoxes}
            onClick={() => setShowBoxes((current) => !current)}
          >
            <BoxIcon size={16} />
            {showBoxes ? "Ocultar caixas" : "Mostrar caixas"}
          </button>
        ) : null}
      </div>
      {total > 1 ? (
        <div className="frame-strip">
          {sources.map((source, index) => (
            <button
              key={source}
              type="button"
              className="frame-thumb"
              aria-pressed={index === selected}
              aria-label={`Ver quadro ${index + 1} de ${total}`}
              onClick={() => setSelected(index)}
            >
              <span className="frame-thumb-image">
                <img src={source} alt="" />
                <FindingsOverlay findings={findingsAt(index)} size={size} fit={BoxFit.Cover} showLabels={false} />
              </span>
              <span className="small muted">{captions[index] ?? `Quadro ${index + 1}`}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
