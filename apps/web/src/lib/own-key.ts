import { getMeta, setMeta, type FieldDB } from "@/lib/data/db";
import { photoCheckBody, photoCheckMessages, readPhotoAnswer, readPhotoText, type CheckProblem, type PhotoAnswer } from "@uchibatake/core/photo-check";

/*
 * The family's own AI, for the plant photo check (bring your own key). We run no AI and hold
 * no AI keys. The choice (provider, key, model) is kept in this field's meta on this phone:
 * meta never syncs, isn't in "Export my field", and isn't sent phone to phone (only the
 * settings row is, and this isn't in it). A photo goes from this phone straight to the
 * provider they chose, or to their own computer (Ollama), never through our server, so it
 * works on every plan, the Offline licence too.
 *
 * Every provider here takes calls from a browser (checked): OpenRouter, OpenAI, Google Gemini
 * and Groq through their chat-completions endpoints, Anthropic through its own SDK, and
 * Ollama on a computer of the family's own (it has to allow this app: OLLAMA_ORIGINS).
 */

export const OWN_KEY = "ownAiKey";

export const PROVIDERS = ["openrouter", "openai", "anthropic", "gemini", "groq", "ollama"] as const;
export type Provider = (typeof PROVIDERS)[number];

export interface OwnKey {
  provider: Provider;
  /** Empty for Ollama (no key on a computer of their own). */
  key: string;
  model: string;
  /** Ollama's address (http://localhost:11434 unless they changed it). */
  url?: string;
}

interface ProviderInfo {
  name: string;
  /** The chat-completions base (OpenAI style), or null for Anthropic (its SDK). */
  base: string | null;
  /** Where to make a key. */
  keys: string | null;
  /** Models tried first when choosing one for them (the first the account has wins). */
  prefer: readonly string[];
  /** Tokens for the answer: some newer models think first, and need room. */
  maxTokens: number;
}

export const OLLAMA_URL = "http://localhost:11434";

export const PROVIDER: Record<Provider, ProviderInfo> = {
  openrouter: { name: "OpenRouter", base: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys", prefer: ["google/gemma-3-27b-it:free"], maxTokens: 1000 },
  openai: { name: "OpenAI", base: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys", prefer: ["gpt-5-mini", "gpt-4.1-mini", "gpt-4o-mini"], maxTokens: 2000 },
  anthropic: { name: "Anthropic", base: null, keys: "https://platform.claude.com/settings/keys", prefer: ["claude-opus-5-5"], maxTokens: 16000 },
  gemini: { name: "Google Gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", keys: "https://aistudio.google.com/apikey", prefer: ["gemini-2.5-flash", "gemini-2.0-flash"], maxTokens: 2000 },
  groq: { name: "Groq", base: "https://api.groq.com/openai/v1", keys: "https://console.groq.com/keys", prefer: ["meta-llama/llama-4-scout-17b-16e-instruct"], maxTokens: 1000 },
  ollama: { name: "Ollama (your own computer)", base: null, keys: null, prefer: ["gemma3", "qwen2.5vl", "llama3.2-vision", "llava", "minicpm-v"], maxTokens: 1000 },
};

const isProvider = (v: unknown): v is Provider => typeof v === "string" && (PROVIDERS as readonly string[]).includes(v);

/** The family's choice, or null. A key saved before models could be chosen gets OpenRouter's default. */
export const getOwnKey = async (db: FieldDB): Promise<OwnKey | null> => {
  const k = await getMeta<Partial<OwnKey>>(db, OWN_KEY);
  if (!k || !isProvider(k.provider)) return null;
  if (k.provider !== "ollama" && (typeof k.key !== "string" || !k.key)) return null;
  const model = typeof k.model === "string" && k.model ? k.model : PROVIDER[k.provider].prefer[0];
  return { provider: k.provider, key: k.key ?? "", model, ...(k.provider === "ollama" ? { url: typeof k.url === "string" && k.url ? k.url : OLLAMA_URL } : {}) };
};

export const forgetOwnKey = (db: FieldDB) => db.meta.delete(OWN_KEY);

/** Changes the model (from the provider's own list). */
export async function setOwnModel(db: FieldDB, model: string): Promise<void> {
  const own = await getOwnKey(db);
  if (own && model) await setMeta(db, OWN_KEY, { ...own, model });
}

const anthropicClient = async (key: string) => {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  // The family's own key, from their own phone: there's no server of ours to keep it on.
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, timeout: 25_000, maxRetries: 1 });
};

const ollamaBase = (url: string) => url.replace(/\/+$/, "");

export type ListResult = { ok: true; models: string[] } | { ok: false; problem: "wrong-key" | "not-now" | "no-ollama" };

/**
 * The models this key (or this Ollama) can use for a photo, which also checks the key: a wrong
 * one is refused here. OpenRouter says which take images; the others list everything.
 */
export async function listModels(provider: Provider, key: string, url = OLLAMA_URL): Promise<ListResult> {
  try {
    if (provider === "anthropic") {
      const client = await anthropicClient(key);
      const models: string[] = [];
      for await (const m of client.models.list()) models.push(m.id);
      return { ok: true, models };
    }
    if (provider === "ollama") {
      const res = await fetch(`${ollamaBase(url)}/api/tags`, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) return { ok: false, problem: "no-ollama" };
      const j = (await res.json()) as { models?: { name?: unknown }[] };
      return { ok: true, models: (j.models ?? []).map((m) => m.name).filter((n): n is string => typeof n === "string") };
    }
    const base = PROVIDER[provider].base!;
    const auth = { authorization: `Bearer ${key}` };
    if (provider === "openrouter") {
      // OpenRouter's list is public, so the key is checked on its own.
      const check = await fetch(`${base}/key`, { headers: auth, signal: AbortSignal.timeout(15_000) });
      if (check.status === 401 || check.status === 403) return { ok: false, problem: "wrong-key" };
      if (!check.ok) return { ok: false, problem: "not-now" };
    }
    const res = await fetch(`${base}/models`, { headers: auth, signal: AbortSignal.timeout(15_000) });
    if (res.status === 400 || res.status === 401 || res.status === 403) return { ok: false, problem: "wrong-key" };
    if (!res.ok) return { ok: false, problem: "not-now" };
    const j = (await res.json()) as { data?: { id?: unknown; architecture?: { input_modalities?: unknown } }[] };
    const all = (j.data ?? []).filter((m) => typeof m.id === "string");
    const models = provider === "openrouter" ? all.filter((m) => Array.isArray(m.architecture?.input_modalities) && m.architecture.input_modalities.includes("image")) : all;
    return { ok: true, models: models.map((m) => (m.id as string).replace(/^models\//, "")) };
  } catch (e) {
    if (provider === "ollama") return { ok: false, problem: "no-ollama" };
    const status = (e as { status?: number }).status;
    return { ok: false, problem: status === 401 || status === 403 ? "wrong-key" : "not-now" };
  }
}

/** The model to start with: the first preferred one the account has, else its first. */
export function chooseModel(provider: Provider, models: string[]): string | null {
  for (const want of PROVIDER[provider].prefer) {
    const hit = models.find((m) => m === want || (provider === "ollama" && m.split(":")[0] === want));
    if (hit) return hit;
  }
  return models[0] ?? null;
}

export type SaveResult = "saved" | "wrong-key" | "offline" | "not-now" | "no-ollama" | "no-models";

/** Checks the key (or that Ollama answers), picks a model, then keeps the choice. */
export async function saveOwnKey(db: FieldDB, provider: Provider, raw: string, url = OLLAMA_URL): Promise<SaveResult> {
  const key = provider === "ollama" ? "" : raw.trim();
  if (provider !== "ollama" && !/^[\x21-\x7e]{10,300}$/.test(key)) return "wrong-key";
  if (provider !== "ollama" && typeof navigator !== "undefined" && !navigator.onLine) return "offline";
  const list = await listModels(provider, key, url);
  if (!list.ok) return list.problem;
  const model = chooseModel(provider, list.models);
  if (!model) return "no-models";
  await setMeta(db, OWN_KEY, { provider, key, model, ...(provider === "ollama" ? { url: ollamaBase(url) } : {}) } satisfies OwnKey);
  return "saved";
}

/** One photo check with the family's own AI, straight from this phone. Null on any failure (the caller uses the rules). */
export async function askWithOwnKey(own: OwnKey, cropName: string, problems: readonly CheckProblem[], symptoms: readonly string[], image: string): Promise<PhotoAnswer | null> {
  const messages = photoCheckMessages(cropName, problems, symptoms, image);
  const info = PROVIDER[own.provider];
  try {
    if (own.provider === "anthropic") {
      const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/.exec(image);
      if (!m) return null;
      const user = messages[1].content as { type: string; text?: string }[];
      const client = await anthropicClient(own.key);
      const msg = await client.messages.create({
        model: own.model,
        max_tokens: info.maxTokens,
        system: messages[0].content as string,
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: m[1] as "image/jpeg" | "image/png" | "image/gif" | "image/webp", data: m[2] } },
              { type: "text", text: user[0].text ?? "" },
            ],
          },
        ],
      });
      if (msg.stop_reason === "refusal") return null;
      const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return readPhotoText(text, problems);
    }
    const url = own.provider === "ollama" ? `${ollamaBase(own.url ?? OLLAMA_URL)}/v1/chat/completions` : `${info.base}/chat/completions`;
    // OpenAI's newer models take max_completion_tokens and only their own temperature.
    const body = own.provider === "openai" ? { model: own.model, max_completion_tokens: info.maxTokens, messages } : photoCheckBody(own.model, messages, info.maxTokens);
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(own.key ? { authorization: `Bearer ${own.key}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(own.provider === "ollama" ? 90_000 : 30_000),
    });
    if (!res.ok) return null;
    return readPhotoAnswer(await res.json(), problems);
  } catch {
    return null;
  }
}

/** Where the photo goes, in words, for the line before it goes. */
export const destination = (own: OwnKey) => (own.provider === "ollama" ? "your own computer (Ollama)" : PROVIDER[own.provider].name);
