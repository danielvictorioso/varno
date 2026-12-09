/** Option value -> display colour, shared by swatches and the procedural 3D materials. */
export const OPTION_COLORS: Record<string, string> = {
  // finish
  steel: "#c4c8cd",
  "black-pvd": "#23272e",
  bronze: "#a8794a",
  titanium: "#8b9096",
  natural: "#b98e5c",
  dark: "#4a3022",
  charcoal: "#3b3d41",
  olive: "#5f6341",
  // dial
  slate: "#5b6672",
  ivory: "#ece6d6",
  black: "#16191d",
  graphite: "#3b4048",
  midnight: "#1f2a44",
  forest: "#2f4a3a",
  ash: "#a9aaa6",
  umber: "#6a4a36",
  champagne: "#d9c7a0",
  sand: "#cdb98f",
  // strap
  "black-leather": "#1d1a18",
  "tan-leather": "#a9733f",
  "brown-leather": "#5a3a25",
  "grey-leather": "#7b7d80",
  "navy-leather": "#25304a",
  "titanium-bracelet": "#8b9096",
  "steel-bracelet": "#c4c8cd",
  rubber: "#202428",
  canvas: "#8a8468",
  "olive-canvas": "#5f6341",
  "black-canvas": "#25262a",
  "olive-nylon": "#5f6341",
  "navy-nylon": "#243352",
  "grey-nylon": "#7d8083",
};

export function optionColor(value: string | undefined, fallback = "#8a919c"): string {
  return (value && OPTION_COLORS[value]) || fallback;
}
