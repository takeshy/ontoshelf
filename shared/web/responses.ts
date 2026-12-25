// OpenAI's newer models refuse tools at /chat/completions, the only address the runtime knows, and
// take them at /responses. This stands between the two: a request to OpenAI goes out in the newer
// form, and the answer comes back in the form the runtime reads. Other providers are left alone.

const CHAT = "https://api.openai.com/v1/chat/completions", RESPONSES = "https://api.openai.com/v1/responses";

const LUNA = "gpt-6-luna";

interface Call { id: string; function: { name: string; arguments: string } }
interface Message { role: string; content?: unknown; tool_calls?: Call[]; tool_call_id?: string }
interface Item { type: string; call_id?: string; name?: string; arguments?: string }
interface Event { type: string; delta?: string; item?: Item; message?: string; error?: { message?: string }; response?: { model?: string; error?: { message?: string } | null } }

const text = (content: unknown): string => typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part?.text || "").join("") : content == null ? "" : JSON.stringify(content);

/** What the model thought before it called tools, by its first call. OpenAI keeps no copy, so it is sent back with the results. */
const thoughts = new Map<string, Item[]>();
const MOST_THOUGHTS = 200;
function remember(call: string, items: Item[]) {
  thoughts.set(call, items);
  if (thoughts.size > MOST_THOUGHTS) thoughts.delete(thoughts.keys().next().value!);
}

function inputOf(messages: Message[]): object[] {
  return messages.flatMap((m): object[] => {
    if (m.role === "tool") return [{ type: "function_call_output", call_id: m.tool_call_id, output: text(m.content) }];
    const calls = m.tool_calls || [], said = text(m.content);
    return [...(calls.length ? thoughts.get(calls[0].id) || [] : []), ...(said ? [{ role: m.role, content: said }] : []), ...calls.map((c) => ({ type: "function_call", call_id: c.id, name: c.function.name, arguments: c.function.arguments }))];
  });
}

/** Turns the events of /responses into the chunks of /chat/completions while they arrive. */
function chunks() {
  const reader = new TextDecoder(), writer = new TextEncoder(), thought: Item[] = [];
  let rest = "", first: string | undefined, calls = 0;
  const handle = (event: Event, out: TransformStreamDefaultController<Uint8Array>) => {
    const send = (delta: object, finish_reason: string | null = null, model?: string) => out.enqueue(writer.encode(`data: ${JSON.stringify({ ...(model ? { model } : {}), choices: [{ index: 0, delta, finish_reason }] })}\n\n`));
    const { type, item } = event;
    if (type === "response.created") send({ role: "assistant" }, null, event.response?.model);
    else if (type === "response.output_text.delta" || type === "response.refusal.delta") send({ content: event.delta });
    else if (type === "response.output_item.done" && item?.type === "reasoning") thought.push(item);
    else if (type === "response.output_item.done" && item?.type === "function_call") {
      first ??= item.call_id;
      send({ tool_calls: [{ index: calls++, id: item.call_id, type: "function", function: { name: item.name, arguments: item.arguments } }] });
    } else if (type === "response.completed" || type === "response.incomplete") {
      if (first && thought.length) remember(first, thought);
      send({}, type === "response.incomplete" ? "length" : calls ? "tool_calls" : "stop");
    } else if (type === "response.failed" || type === "error") throw new Error(event.error?.message || event.response?.error?.message || event.message || "OpenAI could not finish the answer.");
  };
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(part, out) {
      const lines = (rest + reader.decode(part, { stream: true })).split("\n");
      rest = lines.pop()!;
      for (const line of lines) if (line.startsWith("data:") && line.slice(5).trim() !== "[DONE]") handle(JSON.parse(line.slice(5)), out);
    },
  });
}

/** The model a visitor with an OpenAI key gets unless they name another. It costs less than the runtime's own choice. */
export function preferLuna(providers: { name: string; model: string }[]) {
  const openai = providers.find((p) => p.name === "OpenAI");
  if (openai) openai.model = LUNA;
}

/** Sends what the runtime asks OpenAI's older address to the newer one. */
export const viaResponses = (send: typeof fetch): typeof fetch => async (url, init) => {
  if (url !== CHAT || typeof init?.body !== "string") return send(url, init);
  const { model, messages, tools, tool_choice } = JSON.parse(init.body) as { model: string; messages: Message[]; tools?: { function: object }[]; tool_choice?: string };
  const answer = await send(RESPONSES, { ...init, body: JSON.stringify({
    model, input: inputOf(messages), stream: true, store: false, include: ["reasoning.encrypted_content"],
    // At its usual effort, Luna now and then fills a call's arguments with blanks until the time is up (5 of 55 tries; at low, none of 55).
    ...(model.startsWith(LUNA) ? { reasoning: { effort: "low" } } : {}),
    // Without strict: false, OpenAI makes every optional field required.
    ...(tools?.length ? { tools: tools.map((t) => ({ type: "function", strict: false, ...t.function })), tool_choice } : {}),
  }) });
  return answer.ok && answer.body ? new Response(answer.body.pipeThrough(chunks()), { status: answer.status, headers: { "Content-Type": "text/event-stream" } }) : answer;
};
