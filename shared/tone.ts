// The board marks things in yellow. Every study group has a highlighter of its own, on its site and wherever it is compared.
const TONES = ["#8fd3ff", "#ffb057", "#c9b5ff", "#86e5ab", "#ff9fc8", "#d3ec55", "#ff9d86"];

/** A group's colour, from its id, so every site shows the same one. Black text is readable on all of them. */
export function toneOf(id: string): string {
  let sum = 37;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) >>> 0;
  return TONES[sum % TONES.length];
}
