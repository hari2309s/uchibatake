import { cropById } from "@uchibatake/content";
import { gate, readJson, refuse } from "@/lib/server/guard";
import { sharedLimiter } from "@/lib/server/rate";
import { isPhoto, MAX_IMAGE_CHARS, photoCheckBody, photoCheckMessages, readPhotoAnswer } from "@uchibatake/core/photo-check";

/*
 * Plant diagnosis (07a → 07b), server side only: keys never reach the
 * browser. The photo is sent to a free vision model (Groq, else OpenRouter)
 * with the crop's curated problem list, and the model must pick from that
 * list. The photo isn't stored or logged here. The question and the answer check are shared
 * with a phone that uses the family's own key (core/photo-check), which never comes here.
 */

/*
 * Only this app's pages may use the route (same origin: a browser's word, which a script can
 * fake), and each address gets a few looks per ten minutes, counted across every server
 * instance (lib/server/rate.ts), so the free model key isn't spent by anyone else.
 */
const allowed = sharedLimiter({ bucket: "diagnose", perWindow: 8, windowMs: 10 * 60_000 });

interface Provider {
  url: string;
  key: string;
  model: string;
  name: string;
}

function provider(): Provider | null {
  if (process.env.GROQ_API_KEY)
    return { name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: process.env.GROQ_API_KEY, model: process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct" };
  if (process.env.OPENROUTER_API_KEY)
    return { name: "openrouter", url: "https://openrouter.ai/api/v1/chat/completions", key: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_VISION_MODEL || "google/gemma-3-27b-it:free" };
  return null;
}

export async function POST(req: Request) {
  const refused = gate(req, { origin: true }) ?? (await allowed(req));
  if (refused) return refused;
  const p = provider();
  if (!p) return refuse("no-model", 503);
  const body = await readJson(req, MAX_IMAGE_CHARS + 4_000);
  if (!body) return refuse("bad-request", 400);
  const crop = typeof body.cropId === "string" ? cropById(body.cropId) : undefined;
  const problems = crop?.problems ?? [];
  if (!crop || !problems.length || !isPhoto(body.image)) return refuse("bad-request", 400);
  const messages = photoCheckMessages(crop.name, problems, Array.isArray(body.symptoms) ? body.symptoms : [], body.image);

  try {
    const res = await fetch(p.url, {
      method: "POST",
      headers: { authorization: `Bearer ${p.key}`, "content-type": "application/json" },
      body: JSON.stringify(photoCheckBody(p.model, messages)),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return refuse("model-unavailable", 502);
    const answer = readPhotoAnswer(await res.json(), problems);
    if (!answer) return refuse("model-unavailable", 502);
    return Response.json({ ...answer, by: p.name });
  } catch {
    return refuse("model-unavailable", 502);
  }
}
