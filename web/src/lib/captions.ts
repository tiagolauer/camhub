const MAX_CAPTION_LENGTH = 120;

const normalize = (text: string): string =>
  text
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const frameCaptions = (timeline: readonly string[], description: string | null): readonly (string | null)[] => {
  const seen = new Set<string>(description ? [normalize(description)] : []);
  return timeline.map((caption) => {
    const key = normalize(caption);
    if (!key || seen.has(key) || caption.length > MAX_CAPTION_LENGTH) {
      return null;
    }
    seen.add(key);
    return caption.trim();
  });
};
