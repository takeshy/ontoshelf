/** Line drawings for the meeting's buttons. Each stands beside a word or has a label. */
const PATHS: Record<string, string> = {
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  "mic-off": "M4 3l16 18M9 9v2a3 3 0 0 0 4.5 2.6M15 11V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 10.5 6M19 11a7 7 0 0 1-.6 2.8M12 18v3",
  camera: "M3 7h12v10H3zM15 11l6-3.5v9L15 13",
  "camera-off": "M4 3l16 18M7 7H3v10h12v-2M11 7h4v4l6-3.5v9L18 15",
  screen: "M3 4h18v12H3zM8 20h8M12 16v4M12 13V7M9 10l3-3 3 3",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.5a6.5 6.5 0 0 1 3.5 5.5",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  leave: "M3 13.5c5-4.6 13-4.6 18 0l-2 2.8-4-1.6v-2.6a12 12 0 0 0-6 0v2.6l-4 1.6z",
  chat: "M4 4h16v12H9l-5 4z", clip: "M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4L14.5 7", send: "M4 4l17 8-17 8 3-8zM7 12h14",
  window: "M3 5h18v14H3zM12 12h6v4h-6z", more: "M12 5.5v.01M12 12v.01M12 18.5v.01", close: "M5 5l14 14M19 5L5 19", file: "M6 3h8l4 4v14H6zM14 3v4h4",
  larger: "M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7",
  smaller: "M20 10h-6V4M4 14h6v6M14 10l6-6M10 14l-6 6",
  previous: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7",
};
export function icon(name: string): SVGSVGElement {
  const space = "http://www.w3.org/2000/svg", svg = document.createElementNS(space, "svg"), path = document.createElementNS(space, "path");
  for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", class: "icon", "aria-hidden": "true" })) svg.setAttribute(key, value);
  path.setAttribute("d", PATHS[name]); svg.append(path);
  return svg;
}
