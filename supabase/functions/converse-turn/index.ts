import { createClient } from "https://esm.sh/@supabase/supabase-js@2.42.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS, PUT, DELETE",
};

function handleCors(req: Request): Response | null {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  return null;
}

function formatError(error: unknown, status = 400): Response {
  console.error("API Error:", error);
  const message = error instanceof Error ? error.message : String(error);
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function formatResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function verifyUser(req: Request): Promise<string> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) throw new Error("Missing Authorization header");
  const token = authHeader.replace("Bearer ", "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const client = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false } });
  const { data: { user }, error } = await client.auth.getUser(token);
  if (error || !user) {
    throw new Error("Invalid JWT or unauthorized: " + (error?.message ?? "User not found"));
  }
  return user.id;
}

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(userId: string, limit = 60, windowMs = 60_000) {
  const now = Date.now();
  const state = rateLimitMap.get(userId);
  if (!state || now > state.resetAt) {
    rateLimitMap.set(userId, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (state.count >= limit) throw new Error("Rate limit exceeded. Please try again later.");
  state.count += 1;
}

async function getSecret(name: string): Promise<string> {
  const envVal = Deno.env.get(name);
  if (envVal) return envVal;

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(`${name} is not configured in Supabase environment or vault`);
  }

  const client = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const { data, error } = await client.rpc("get_decrypted_secret", { secret_name: name });
  if (error || !data) {
    throw new Error(`${name} is not configured in Supabase environment or vault`);
  }
  return data as string;
}

async function logUsageEvent(
  userId: string,
  eventType: string,
  quantity: number,
  unit: string,
  metadata: Record<string, unknown> = {},
) {
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) return;
    const client = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    await client.from("usage_events").insert({ user_id: userId, event_type: eventType, quantity, unit, metadata });
  } catch (error) {
    console.error("Error logging usage event:", error);
  }
}

function safeParseAIJson<T extends Record<string, unknown>>(
  text: string,
  fieldTypes: Record<keyof T & string, "string" | "array" | "any">,
): T {
  let cleanJson = text.trim();
  const firstBrace = cleanJson.indexOf("{");
  const lastBrace = cleanJson.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1) {
    cleanJson = cleanJson.substring(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(cleanJson) as T;
  } catch {
    const result = {} as Record<string, unknown>;
    for (const [key, type] of Object.entries(fieldTypes)) {
      if (type === "array") {
        result[key] = [];
        continue;
      }
      const regex = new RegExp(`"${key}"\\s*:\\s*(?:"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"|([^,\\s\\}\\]]+))`);
      const match = text.match(regex);
      result[key] = match?.[1]?.replace(/\\"/g, "\"").replace(/\\n/g, "\n") ?? match?.[2]?.trim() ?? "";
    }
    return result as T;
  }
}

const languageNames: Record<string, string> = {
  af: "Afrikaans",
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ru: "Russian",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  ar: "Arabic",
  hi: "Hindi",
  ta: "Tamil",
  te: "Telugu",
  bn: "Bengali",
  th: "Thai",
  vi: "Vietnamese",
  id: "Indonesian",
  ms: "Malay",
  pl: "Polish",
  da: "Danish",
  no: "Norwegian",
  fi: "Finnish",
  uk: "Ukrainian",
  el: "Greek",
  he: "Hebrew",
  cs: "Czech",
  ro: "Romanian",
  hu: "Hungarian",
  sw: "Swahili",
  fa: "Persian",
  ml: "Malayalam",
  kn: "Kannada",
  mr: "Marathi",
  gu: "Gujarati",
  pa: "Punjabi",
  ur: "Urdu",
  hy: "Armenian",
  as: "Assamese",
  az: "Azerbaijani",
  be: "Belarusian",
  bs: "Bosnian",
  bg: "Bulgarian",
  ca: "Catalan",
  ceb: "Cebuano",
  ny: "Chichewa",
  hr: "Croatian",
  et: "Estonian",
  fil: "Filipino",
  gl: "Galician",
  ka: "Georgian",
  ha: "Hausa",
  is: "Icelandic",
  ga: "Irish",
  jv: "Javanese",
  kk: "Kazakh",
  ky: "Kyrgyz",
  lv: "Latvian",
  ln: "Lingala",
  lt: "Lithuanian",
  lb: "Luxembourgish",
  mk: "Macedonian",
  ne: "Nepali",
  ps: "Pashto",
  sr: "Serbian",
  sd: "Sindhi",
  sk: "Slovak",
  sl: "Slovenian",
  so: "Somali",
  cy: "Welsh",
  nl: "Dutch",
  sv: "Swedish",
  tr: "Turkish",
};

const MAX_AUDIO_BYTES = 12 * 1024 * 1024;

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function normalizeLanguage(codeOrName: string | null | undefined) {
  const raw = (codeOrName || "").toLowerCase().trim();
  if (!raw) return { code: "und", name: "Detected language" };
  const directName = languageNames[raw];
  if (directName) return { code: raw, name: directName };
  const found = Object.entries(languageNames).find(([, name]) => name.toLowerCase() === raw);
  if (found) return { code: found[0], name: found[1] };
  return { code: raw.slice(0, 12), name: codeOrName || "Detected language" };
}

function detectLanguageFromText(value: string) {
  const scripts: Array<{ pattern: RegExp; code: string; name: string }> = [
    { pattern: /[\u0B80-\u0BFF]/, code: "ta", name: "Tamil" },
    { pattern: /[\u0900-\u097F]/, code: "hi", name: "Hindi" },
    { pattern: /[\u0C00-\u0C7F]/, code: "te", name: "Telugu" },
    { pattern: /[\u0C80-\u0CFF]/, code: "kn", name: "Kannada" },
    { pattern: /[\u0D00-\u0D7F]/, code: "ml", name: "Malayalam" },
    { pattern: /[\u0980-\u09FF]/, code: "bn", name: "Bengali" },
    { pattern: /[\u0A80-\u0AFF]/, code: "gu", name: "Gujarati" },
    { pattern: /[\u0A00-\u0A7F]/, code: "pa", name: "Punjabi" },
    { pattern: /[\u0600-\u06FF]/, code: "ar", name: "Arabic" },
    { pattern: /[\u0590-\u05FF]/, code: "he", name: "Hebrew" },
    { pattern: /[\u4E00-\u9FFF]/, code: "zh", name: "Chinese" },
    { pattern: /[\u3040-\u309F\u30A0-\u30FF]/, code: "ja", name: "Japanese" },
    { pattern: /[\uAC00-\uD7AF]/, code: "ko", name: "Korean" },
    { pattern: /[\u0E00-\u0E7F]/, code: "th", name: "Thai" },
    { pattern: /[\u0400-\u04FF]/, code: "ru", name: "Russian" },
    { pattern: /[\u0370-\u03FF]/, code: "el", name: "Greek" },
    { pattern: /[\u0530-\u058F]/, code: "hy", name: "Armenian" },
    { pattern: /[\u10A0-\u10FF]/, code: "ka", name: "Georgian" },
  ];
  const detected = scripts.find((item) => item.pattern.test(value));
  if (detected) return detected;
  if (/^[\x00-\x7F\s.,!?'"-]+$/.test(value) && /[a-z]/i.test(value)) return { code: "en", name: "English" };
  return { code: "und", name: "Detected language" };
}

function cleanTranslatedText(value: string | null | undefined) {
  const trimmed = (value || "").trim();
  if (
    !trimmed ||
    trimmed === "[Translation Failed]" ||
    trimmed.startsWith("{") ||
    trimmed === "translated_text:"
  ) {
    return "";
  }
  return trimmed
    .replace(/^translation\s*:\s*/i, "")
    .replace(/^translated_text\s*:\s*/i, "")
    .trim();
}

function looksPartial(source: string, translated: string, target: string) {
  const clean = cleanTranslatedText(translated);
  if (!clean) return true;
  if (target.toLowerCase() === "en" && /[\u0B80-\u0BFF]/.test(source) && clean.length < 8) return true;
  if (source.length > 24 && clean.length < Math.min(12, source.length * 0.25)) return true;
  return false;
}

async function translateTextOnly(geminiApiKey: string, sourceText: string, sourceLanguage: string, targetName: string) {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": geminiApiKey,
      },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [{
            text: [
              `Translate this ${sourceLanguage || "detected language"} text into ${targetName}.`,
              "Return only JSON: {\"translated_text\":\"...\"}",
              "Translate the complete meaning. Do not return a fragment.",
              sourceText,
            ].join("\n"),
          }],
        }],
        generationConfig: {
          responseMimeType: "application/json",
          maxOutputTokens: 1024,
          temperature: 0,
        },
      }),
    },
  );

  const responseBody = await response.text();
  if (!response.ok) {
    throw new Error(`Gemini text translation retry returned status ${response.status}: ${responseBody}`);
  }

  const data = JSON.parse(responseBody);
  const modelText = data.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text || "")
    .join("")
    .trim();
  if (!modelText) return "";

  const parsed = safeParseAIJson<{ translated_text: string; translation: string }>(modelText, {
    translated_text: "string",
    translation: "string",
  });
  return cleanTranslatedText(parsed.translated_text || parsed.translation);
}

Deno.serve(async (req) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  try {
    const userId = await verifyUser(req);
    checkRateLimit(userId, 40, 60_000);

    if (!(req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      return formatError("Invalid Content-Type. Must be multipart/form-data");
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const target = formData.get("target")?.toString().trim() || "en";
    if (!(file instanceof File)) return formatError("Missing parameter: file");
    if (file.size === 0) return formatError("The recorded audio file is empty");
    if (file.size > MAX_AUDIO_BYTES) return formatError("Audio file exceeds the 12MB limit");

    const targetName = languageNames[target.toLowerCase()] || target;
    const prompt = [
      "You are a low-latency speech translation engine.",
      "Listen to the audio, auto-detect the spoken human language, transcribe it exactly, and translate it.",
      `Target translation language: ${targetName} (${target}).`,
      "Return only valid JSON with keys: source_text, translated_text, detected_language, detected_language_name.",
      "detected_language must be an ISO 639 language code when possible. detected_language_name must be the human language name.",
      "source_text must be the full transcript. translated_text must be the full translated sentence or paragraph, never a single-word fragment.",
      "If the source and target language are the same, translated_text must equal source_text.",
      "Do not explain. Do not add markdown.",
    ].join("\n");

    const geminiApiKey = await getSecret("GEMINI_API_KEY");
    const mimeType = file.type || "audio/webm";
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiApiKey,
        },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: prompt },
              { inlineData: { mimeType, data: await blobToBase64(file) } },
            ],
          }],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 1024,
            temperature: 0,
          },
        }),
      },
    );

    const responseBody = await response.text();
    if (!response.ok) {
      throw new Error(`Gemini converse turn returned status ${response.status}: ${responseBody}`);
    }

    const data = JSON.parse(responseBody);
    const modelText = data.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text || "")
      .join("")
      .trim();
    if (!modelText) throw new Error("Converse turn returned empty text");

    const parsed = safeParseAIJson<{
      source_text: string;
      translated_text: string;
      detected_language: string;
      detected_language_name: string;
      transcript: string;
      translation: string;
    }>(modelText, {
      source_text: "string",
      translated_text: "string",
      detected_language: "string",
      detected_language_name: "string",
      transcript: "string",
      translation: "string",
    });

    const sourceText = (parsed.source_text || parsed.transcript || "").trim();
    let detected = normalizeLanguage(parsed.detected_language || parsed.detected_language_name);
    const scriptDetected = detectLanguageFromText(sourceText);
    if (scriptDetected.code !== "und" && scriptDetected.code !== detected.code) {
      detected = scriptDetected;
    } else if (detected.code === "und") {
      detected = scriptDetected;
    }
    let translatedText = cleanTranslatedText(parsed.translated_text || parsed.translation || sourceText);

    if (!sourceText) {
      throw new Error("Could not capture speech. Please speak clearly and try again.");
    }

    if (detected.code.toLowerCase() === target.toLowerCase()) {
      translatedText = sourceText;
    } else if (looksPartial(sourceText, translatedText, target)) {
      translatedText = await translateTextOnly(geminiApiKey, sourceText, detected.name, targetName);
    }

    if (looksPartial(sourceText, translatedText, target) && detected.code.toLowerCase() !== target.toLowerCase()) {
      throw new Error("Translation returned an incomplete result. Please try again.");
    }

    await logUsageEvent(userId, "translation", file.size, "bytes", {
      provider: "google",
      model: "gemini-2.5-flash",
      feature: "converse-turn",
      detected_language: detected.code,
      target_language: target,
    });

    return formatResponse({
      source_text: sourceText,
      translated_text: translatedText,
      detected_language: detected.code,
      detected_language_name: parsed.detected_language_name || detected.name,
      target_language: target,
      target_language_name: targetName,
    });
  } catch (error) {
    return formatError(error);
  }
});
