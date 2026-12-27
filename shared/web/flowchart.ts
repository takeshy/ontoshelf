// Only load the flowchart renderer when someone opens a diagram.
import { register, render } from "pele/core";
import flowchart from "pele/diagrams/flowchart";

register(flowchart);

export function renderDiagram(source: string) {
  return render(source, {
    links: false, images: false, responsive: false, fontSize: 16,
    config: { flowchart: { rankSpacing: 20, nodeSpacing: 26 } },
    maxEdges: 100, limit: 20000, outputLimit: 500000,
  });
}
