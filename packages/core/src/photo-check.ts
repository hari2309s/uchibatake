/*
 * The plant photo check's question and answer. The phone asks with the family's own key,
 * straight to the provider (we run no AI). The model may only choose from the crop's curated
 * problems, and only ids from that list come back out (curated content, not model output: the
 * model's own words are never shown).
 */

export interface CheckProblem {
  id: string;
  name: string;
  signs?: string;
}

/** The symptom chips, in words for the model. Anything else is dropped. */
export const SYMPTOM_WORDS: Record<string, string> = { holes: "holes in leaves", yellow: "yellow leaves", spots: "spots", drooping: "drooping", other: "something else" };

/** At most this much photo (~1.5 MB of base64; the phone shrinks it to 768 px first). */
export const MAX_IMAGE_CHARS = 2_000_000;

export const isPhoto = (image: unknown): image is string => typeof image === "string" && image.startsWith("data:image/") && image.length <= MAX_IMAGE_CHARS;

/** The chat messages (OpenAI style, which Groq and OpenRouter both take) for one photo. */
export function photoCheckMessages(cropName: string, problems: readonly CheckProblem[], symptoms: readonly unknown[], image: string) {
  const crop = cropName.toLowerCase();
  const noticed = symptoms.filter((s): s is string => typeof s === "string" && Object.hasOwn(SYMPTOM_WORDS, s)).map((s) => SYMPTOM_WORDS[s]);
  const list = problems.map((x) => `- ${x.id}: ${x.name}${x.signs ? ` (${x.signs})` : ""}`).join("\n");
  const system =
    `You help a beginner gardener look at a photo of their ${crop}. ` +
    `Choose ONLY from these known problems for ${crop}:\n${list}\n` +
    `Reply with JSON only: {"likely": "<id or null>", "also": ["<id>", ...], "seen": "<one short, calm sentence about what you see>"}. ` +
    `Use null for likely if the photo doesn't show a plant, or none of the problems fit. Never give percentages or advice.`;
  const user = `They noticed: ${noticed.join(", ") || "nothing specific"}.`;
  return [
    { role: "system", content: system },
    { role: "user", content: [{ type: "text", text: user }, { type: "image_url", image_url: { url: image } }] },
  ];
}

/** The request body for a chat-completions endpoint. Room for a model that thinks before it answers. */
export const photoCheckBody = (model: string, messages: ReturnType<typeof photoCheckMessages>, maxTokens = 1000) => ({ model, temperature: 0.2, max_tokens: maxTokens, messages });

export interface PhotoAnswer {
  likely: string | null;
  also: string[];
  seen: string | null;
}

/** The model's reply, reduced to ids from the list (at most two more), or null if it isn't an answer. */
export function readPhotoAnswer(reply: unknown, problems: readonly CheckProblem[]): PhotoAnswer | null {
  const text = (reply as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  return readPhotoText(text, problems);
}

/** The model's answer as text (any provider), reduced the same way. */
export function readPhotoText(text: unknown, problems: readonly CheckProblem[]): PhotoAnswer | null {
  if (typeof text !== "string") return null;
  let json: { likely?: unknown; also?: unknown; seen?: unknown };
  try {
    json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
  if (!json || typeof json !== "object") return null;
  const ids = new Set(problems.map((x) => x.id));
  const likely = typeof json.likely === "string" && ids.has(json.likely) ? json.likely : null;
  const also = Array.isArray(json.also) ? [...new Set(json.also.filter((x): x is string => typeof x === "string" && ids.has(x) && x !== likely))].slice(0, 2) : [];
  const seen = typeof json.seen === "string" ? json.seen.slice(0, 200) : null;
  return { likely, also, seen };
}
