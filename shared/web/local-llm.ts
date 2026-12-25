import type { ChatReply, ChatRequest } from "./assistant.ts";
import type { Fill } from "./on-device.ts";

export const DEV_URL = "http://127.0.0.1:8082/v1";
export interface LocalServer {
  url: string;
  authenticated: boolean;
  models(): Promise<string[]>;
  use(model: string, ontology: boolean): LocalModel;
}
export interface LocalModel {
  server: LocalServer;
  model: string;
  ontology: boolean;
  fill: Fill;
  chat(request: ChatRequest): Promise<ChatReply>;
}

/** Never infer development mode from the host or a saved preference. */
export function endpoint(value: string, development = false) {
  const base = new URL(value.trim());
  if (base.username || base.password || /[?#]/.test(base.href) || !(base.protocol === "https:" || (development && base.protocol === "http:"))) {
    throw new Error("Invalid LLM URL");
  }
  return base.href.replace(/\/+$/, "");
}

/** Bind a key to one validated URL. It stays in this closure, outside the agent and its settings. */
export function localServer(value: string, apiKey: string, development = false): LocalServer {
  const url = endpoint(value, development), key = apiKey.trim();
  if (!development && !key) throw new Error("Missing API key");
  if (/[^\x21-\x7e]/.test(key)) throw new Error("Invalid API key");

  async function request(path: string, timeout: number, body?: object, signal?: AbortSignal) {
    const limit = AbortSignal.timeout(timeout);
    const response = await fetch(new URL(url + path), {
      credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store",
      method: body ? "POST" : "GET",
      headers: {
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
      body: body ? JSON.stringify(body) : undefined,
    });
    // The server's error body might include credentials.
    if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
    return response.json();
  }

  async function models(): Promise<string[]> {
    const { data } = await request("/models", 10000);
    const names = Array.isArray(data) ? data.map((row) => row?.id).filter((id): id is string => typeof id === "string" && !!id.trim()) : [];
    if (!names.length) throw new Error("No models");
    return [...new Set(names)];
  }

  function use(name: string, ontology: boolean) {
    const model = name.trim();
    if (!model) throw new Error("Missing model");
    const fill: Fill = async ({ system, examples = [], text, schema, signal }) => {
      const result = await request("/chat/completions", 45000, {
        model, messages: [
          { role: "system", content: system },
          ...examples.flatMap(({ from, to }) => [{ role: "user", content: from }, { role: "assistant", content: JSON.stringify(to) }]),
          { role: "user", content: text },
        ],
        temperature: 0, max_tokens: 256, chat_template_kwargs: { enable_thinking: false },
        response_format: { type: "json_schema", json_schema: { name: "form", strict: true, schema } },
      }, signal);
      const choice = result.choices?.[0];
      if (choice?.finish_reason !== "stop") throw new Error("LLM did not finish the form");
      return JSON.parse(choice.message.content);
    };
    // In free mode the model can propose calls. Execution and confirmation stay with the runtime.
    const chat = async ({ messages, tools, signal, onContentDelta }: ChatRequest): Promise<ChatReply> => {
      const result = await request("/chat/completions", 85000, {
        model, messages, ...(tools?.length ? { tools } : {}), stream: false,
      }, signal);
      const choice = result.choices?.[0], message = choice?.message;
      if (!message || !["stop", "tool_calls"].includes(choice.finish_reason)) throw new Error("LLM did not finish the reply");
      const content = typeof message.content === "string" ? message.content : "";
      const toolCalls: ChatReply["toolCalls"] = message.tool_calls ?? [];
      if (!Array.isArray(toolCalls) || (!content && !toolCalls.length) || toolCalls.some((call) =>
        call?.type !== "function" || typeof call.id !== "string" || typeof call.function?.arguments !== "string" ||
        !tools?.some((tool) => tool.function.name === call.function?.name))) throw new Error("Invalid LLM tool call");
      if (content) onContentDelta?.(content);
      return { content, toolCalls, finishReason: choice.finish_reason, model, usage: null };
    };
    return { server, model, ontology, fill, chat };
  }
  const server = { url, authenticated: !!key, models, use };
  return server;
}
