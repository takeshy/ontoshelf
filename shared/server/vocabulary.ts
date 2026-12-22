import bundled from "../vocab/subjects.json" with { type: "json" };
import type { SubjectData } from "../vocab.ts";

export const BUNDLED = bundled as unknown as SubjectData[];
