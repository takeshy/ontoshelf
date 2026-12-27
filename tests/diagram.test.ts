import assert from "node:assert/strict";
import { test } from "node:test";
import { judgeApplication, judgeMatch } from "../shared/judge.ts";
import { renderDiagram } from "../shared/web/flowchart.ts";

test("the downloadable diagrams render as standalone SVG in both languages", () => {
  const facts = { event_id: "e", capacity: 10, registered: 2, deadline: "2027-01-01T00:00:00Z", requires: [] };
  for (const lang of ["en", "ja"] as const) {
    const options = { now: 0, withDiagram: true, lang };
    const match = judgeMatch(facts, { level: "advanced" }, [], options);
    const apply = judgeApplication(facts, false, options);
    for (const judgement of [match, apply]) {
      const { svg } = renderDiagram(judgement.diagram!());
      assert.match(svg, /^<svg /);
      assert.ok(svg.includes(lang === "ja" ? "成立" : "Met"));
      assert.doesNotMatch(svg, /<(?:script|image|a)\b/);
    }
  }
});
