import { motionOutsideObjects, type FrameFindings } from "@/lib/events";
import { OBJECT_LABEL } from "@/lib/labels";

export enum BoxFit {
  Contain = "xMidYMid meet",
  Cover = "xMidYMid slice",
}

export type FrameSize = {
  readonly width: number;
  readonly height: number;
};

export const DEFAULT_FRAME_SIZE: FrameSize = { width: 1600, height: 900 };

const CORNER_RATIO = 0.006;
const LABEL_FONT_RATIO = 0.018;
const LABEL_PADDING_RATIO = 0.4;
const PERCENT = 100;

const labelBaseline = (top: number, fontSize: number, padding: number): number =>
  top > fontSize + padding ? top - padding : top + fontSize + padding;

type FindingsOverlayProps = {
  readonly findings: FrameFindings;
  readonly size?: FrameSize;
  readonly fit?: BoxFit;
  readonly showLabels?: boolean;
};

export const FindingsOverlay = ({
  findings,
  size = DEFAULT_FRAME_SIZE,
  fit = BoxFit.Contain,
  showLabels = true,
}: FindingsOverlayProps) => {
  const { detections } = findings;
  const boxes = motionOutsideObjects(findings);
  if (boxes.length === 0 && detections.length === 0) {
    return null;
  }
  const { width, height } = size;
  const corner = width * CORNER_RATIO;
  const fontSize = width * LABEL_FONT_RATIO;
  const padding = fontSize * LABEL_PADDING_RATIO;

  return (
    <svg className="motion-boxes" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={fit} aria-hidden="true">
      {boxes.map(([x, y, boxWidth, boxHeight], index) => (
        <rect
          key={`motion-${index}`}
          className="motion-box"
          x={x * width}
          y={y * height}
          width={boxWidth * width}
          height={boxHeight * height}
          rx={corner}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {detections.map(({ label, score, box: [x, y, boxWidth, boxHeight] }, index) => (
        <g key={`object-${index}`} className="object-box">
          <rect
            x={x * width}
            y={y * height}
            width={boxWidth * width}
            height={boxHeight * height}
            rx={corner}
            vectorEffect="non-scaling-stroke"
          />
          {showLabels ? (
            <text x={x * width + padding} y={labelBaseline(y * height, fontSize, padding)} fontSize={fontSize}>
              {OBJECT_LABEL[label]} {Math.round(score * PERCENT)}%
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
};
