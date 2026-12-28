import { snapshotToMermaid, type Snapshot } from "onto-ts-core";
import { languageName, levelName, pick, type Lang } from "./lang.ts";
import { LEVELS, type MatchRequest, type Status } from "./types.ts";

/** The same snapshot as the verdict. Keep personal details and free text out of the diagram. */
export function sessionDiagram(snapshot: Snapshot, target: string, concept: string, lang: Lang, request: MatchRequest = {}) {
  const say = pick(lang);
  const labels: Record<string, string> = {
    MatchesRequest: say("Matches your request", "希望に合う"),
    AcceptedApplication: say("Can take a seat", "一般枠で申し込める"),
    OpenEvent: say("Session open", "受付条件を満たす"),
    HasSeats: say("Seats available", "空席あり"), BeforeDeadline: say("Before deadline", "締め切り前"),
    FirstApplication: say("First application", "初めての申し込み"),
    SubjectFits: say("Subject matches", "分野が合う"), LanguageFits: say("Language matches", "言語が合う"),
    LevelFits: say("Level matches", "レベルが合う"), RequirementsMet: say("Have everything needed", "持ち物がそろう"),
    FitsSchedule: say("No conflict", "予定が重ならない"), OwnedItem: say("You have it", "持っている"),
    WantedLanguage: request.language ? languageName(request.language, lang) : say("Preferred language", "希望の言語"),
    WantedLevel: request.level ? levelName(request.level, lang) : say("Preferred level", "希望のレベル"),
    Level: say("Level", "対象レベル"), seatsLeft: say("Seats left", "残席"), full: say("Full", "満席"),
    deadlinePassed: say("Past deadline", "締め切り後"), duplicate: say("Already applied", "申し込み済み"),
    subject: say("Subject", "分野"), language: say("Languages", "開催言語"), level: say("Levels", "対象レベル"),
    requires: say("Things to bring", "持ち物"), scheduleClash: say("Conflict", "予定の重複"), event: say("Session", "対象の回"),
  };
  // The engine only colors the target's own checks. For an application the seat and
  // deadline checks belong to the related event, so name and color their actual results there.
  const colors = new Map<string, Status>();
  if (target === "application") {
    const status = { entailed: say("Met", "成立"), refuted: say("Not met", "不成立"), unknown: say("Unknown", "未確定") };
    for (const name of ["OpenEvent", "HasSeats", "BeforeDeadline"]) {
      if (!snapshot.schema.concepts.has(name)) continue;
      const result = snapshot.status("event", name);
      labels[name] += " · " + status[result];
      colors.set(labels[name], result);
    }
  }
  // The label option covers concepts and properties. The enumeration is emitted as literal IDs.
  return snapshotToMermaid(snapshot, target, { concept, lang, labels })
    .replace(/^graph LR/, "graph TD")
    .replace(/^( *n\d+\["(.*)"\])$/gm, (node, _, label) => (colors.has(label) ? `${node}:::${colors.get(label)}` : node))
    .replace(LEVELS.map((level) => "level_" + level).join(", "), LEVELS.map((level) => levelName(level, lang)).join(say(", ", "・")))
    .replace(/分野 以下を含む ([a-z0-9-]+)/, "分野は $1 またはその下位")
    .replace(/Subject includes ([a-z0-9-]+)/, "Subject is $1 or narrower");
}
