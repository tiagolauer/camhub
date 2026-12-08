import { err, ok, type Result } from "./result";

const ICE_GATHERING_TIMEOUT_MS = 2000;
const SDP_CONTENT_TYPE = "application/sdp";

const waitForIceGathering = (peer: RTCPeerConnection): Promise<void> =>
  new Promise((resolve) => {
    if (peer.iceGatheringState === "complete") {
      resolve();
      return;
    }
    const timeout = setTimeout(resolve, ICE_GATHERING_TIMEOUT_MS);
    peer.addEventListener("icegatheringstatechange", () => {
      if (peer.iceGatheringState === "complete") {
        clearTimeout(timeout);
        resolve();
      }
    });
  });

const negotiate = async (peer: RTCPeerConnection, endpoint: string): Promise<Result<void, string>> => {
  const offer = await peer.createOffer();
  await peer.setLocalDescription(offer);
  await waitForIceGathering(peer);

  const localSdp = peer.localDescription?.sdp;
  if (!localSdp) {
    return err("Failed to build local SDP offer");
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": SDP_CONTENT_TYPE },
    body: localSdp,
  });
  if (!response.ok) {
    return err(`WHEP endpoint responded ${response.status}`);
  }

  await peer.setRemoteDescription({ type: "answer", sdp: await response.text() });
  return ok(undefined);
};

export const connectWhep = async (
  endpoint: string,
  onTrack: (stream: MediaStream) => void,
): Promise<Result<RTCPeerConnection, string>> => {
  const peer = new RTCPeerConnection();
  peer.addTransceiver("video", { direction: "recvonly" });
  peer.addTransceiver("audio", { direction: "recvonly" });
  peer.addEventListener("track", (event) => {
    const [stream] = event.streams;
    if (stream) {
      onTrack(stream);
    }
  });

  try {
    const negotiated = await negotiate(peer, endpoint);
    if (!negotiated.ok) {
      peer.close();
      return negotiated;
    }
    return ok(peer);
  } catch (cause) {
    peer.close();
    return err(cause instanceof Error ? cause.message : "Unknown WHEP error");
  }
};
