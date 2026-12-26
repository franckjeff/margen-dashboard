// Dark text on light colors and white text on dark ones, so a badge stays readable whatever color
// an admin picks. Uses the perceived brightness of the color (YIQ).
export function textOn(background: string): string {
  const hex = background.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 >= 150 ? "#282828" : "#fdfdfd";
}

// Where the color picker starts for a status that still has the app's built-in color.
// Close to the built-in light-mode colors in styles.css (.tone-* classes).
export const BUILT_IN_COLORS: Record<string, string> = {
  "order:new": "#ffa94d",
  "order:sent_to_factory": "#ffe066",
  "order:factory_accepted": "#ffe066",
  "order:artwork_approved": "#ffe066",
  "order:in_production": "#ffe066",
  "order:shipped": "#111111",
  "order:cancelled": "#e5484d",
};
export const builtInColor = (key: string) => BUILT_IN_COLORS[key] ?? "#ededed";
