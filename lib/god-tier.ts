/** Public choices only. Production instructions stay on the server. */
export const godTier = [
  ["Story", "ugc-parked-truth"],
  ["Timeline", "structure-timeline audio-voiceover"],
  ["Skeleton", "explainer-inside-view look-bones"],
  ["Product / Most Aware", "ugc-honest-take structure-deal"],
  ["Micro-drama", "cinematic-tense-scene structure-skit"],
  ["Pixar Song", "animated-musical audio-song"],
  ["Claymation", "clay-tale style-clay"],
  ["Long-form Static", "long-form-static audio-silent"],
  ["Authority", "ugc-pro-explains actor-authority"],
  ["Personification", "animated-body-part-speaks"],
  ["Monster", "animated-problem-creature actor-monster"],
  ["Facet", "ugc-work-vent facet"],
  ["Pretty Girl", "ugc-mirror-moment actor-pretty-girl"],
  ["Gay Spokesperson", "ugc-honest-take actor-gay-spokesperson"],
  ["Animal / Baby", "animated-character-home actor-animal"],
  ["Listicle", "ugc-honest-take structure-tips"],
] as const;

export const formatMenu = godTier.map(([name], i) => (i + 1) + " " + name).join(", ");

export function tier(value: string) {
  const item = godTier[Number(value) - 1];
  if (!/^([1-9]|1[0-6])$/.test(value) || !item) return;
  const [name, ids] = item;
  return { name, ids: ids.split(" ") };
}

/** Explicit layer choices override a preset, e.g. animal to baby. */
export function layers(defaults: string[], choices: string[]) {
  const layer = (id: string) => /^(clay|animated|explainer|podcast|ugc|cinematic|vsl|cartoon)-/.test(id)
    ? "base" : id.split("-")[0];
  return [...defaults.filter(id => !choices.some(c => layer(c) === layer(id))), ...choices];
}
