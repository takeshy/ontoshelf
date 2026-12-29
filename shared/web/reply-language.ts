import type { Lang } from "../lang.ts";
import type { ChatRequest } from "./assistant.ts";

interface Network {
  findFrontMan(): string;
  getAgentSpec(name: string): { command?: string };
}

/** The runtime puts command last in the system message, including after tool calls.
 * Only the visitor's agent gets it. Other agents exchange fixed messages in English. */
export function configureVisitor(network: Network, lang: Lang, context?: string) {
  const agent = network.getAgentSpec(network.findFrontMan());
  const language = lang === "ja" ? "Japanese" : "English";
  agent.command = [
    agent.command,
    context,
    "Never infer a session language filter from the interface or the language of a question.",
    lang === "ja" && "Call a gathering コミュニティ, a session 回 and the “Ask with AI” button 「AIで質問する」.",
    `Reply in ${language}, the selected page language, even if the question or results use a different language. Keep original names and titles.`,
  ].filter(Boolean).join("\n");
}

/** Some models mirror the question after a tool call. Remind them alongside it,
 * only in the outgoing copy. The runtime streams only the visitor's agent. */
export function forVisitor(request: ChatRequest, lang: Lang): ChatRequest {
  if (!request.onContentDelta) return request;
  const index = request.messages.findLastIndex(m => m.role === "user");
  const user = request.messages[index];
  if (typeof user?.content !== "string") return request;
  const preference = lang === "ja" ? "日本語で回答してください。" : "Please answer in English.";
  return { ...request, messages: request.messages.with(index, { ...user, content: `${user.content}\n\n${preference}` }) };
}
