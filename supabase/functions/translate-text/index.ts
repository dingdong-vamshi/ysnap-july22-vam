import { createClient } from "https://esm.sh/@supabase/supabase-js@2.42.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS, PUT, DELETE",
};

function handleCors(req: Request): Response | null {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  return null;
}

async function parseJsonBody<T>(req: Request): Promise<T> {
  try {
    return await req.json() as T;
  } catch (error) {
    throw new Error(`Malformed JSON body: ${error instanceof Error ? error.message : String(error)}`);
  }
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
  const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    auth: { persistSession: false },
  });
  const { data: { user }, error } = await client.auth.getUser(token);
  if (error || !user) throw new Error("Invalid JWT or unauthorized: " + (error?.message ?? "User not found"));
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
  const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });
  const { data, error } = await client.rpc("get_decrypted_secret", { secret_name: name });
  if (error || !data) throw new Error(`${name} is not configured in Supabase environment or vault`);
  return data as string;
}

async function logUsageEvent(userId: string, eventType: string, quantity: number, unit: string, metadata: Record<string, unknown> = {}) {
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

function safeParseAIJson<T extends Record<string, any>>(text: string, fieldTypes: Record<keyof T & string, "string" | "array" | "any">): T {
  let cleanJson = text.trim();
  const firstBrace = cleanJson.indexOf("{");
  const lastBrace = cleanJson.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1) cleanJson = cleanJson.substring(firstBrace, lastBrace + 1);
  try {
    return JSON.parse(cleanJson) as T;
  } catch {
    const result = {} as any;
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

async function generateTextResult(prompt: string, systemInstruction: string, jsonMode = false, fast = false): Promise<{ text: string; model: string }> {
  const openRouterApiKey = await getSecret("OPENROUTER_API_KEY");
  const models = fast
    ? ["google/gemini-3.5-flash-lite", "google/gemini-3.5-flash", "google/gemini-3.1-flash-lite"]
    : ["google/gemini-3.5-flash", "google/gemini-3.1-flash"];
  let lastError = "";

  for (const model of models) {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${openRouterApiKey}`,
        "HTTP-Referer": "https://ysnap.app",
        "X-Title": "YSnap App",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: prompt },
        ],
        temperature: 0,
        max_tokens: fast ? 512 : 2048,
        response_format: jsonMode ? { type: "json_object" } : undefined,
      }),
    });

    const responseBody = await response.text();
    if (!response.ok) {
      lastError = `OpenRouter ${model} returned status ${response.status}: ${responseBody}`;
      console.warn(lastError);
      if ([400, 404, 429, 500, 502, 503, 504].includes(response.status)) continue;
      throw new Error(lastError);
    }

    const data = JSON.parse(responseBody);
    const text = data.choices?.[0]?.message?.content?.trim();
    if (text) return { text, model };
    lastError = `OpenRouter ${model} returned an empty response: ${responseBody}`;
  }

  throw new Error(lastError || "OpenRouter translation failed");
}

Deno.serve(async (req) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  try {
    const userId = await verifyUser(req);
    checkRateLimit(userId);

    const { source, target, text, persist, fast } = await parseJsonBody<{
      source?: string;
      target: string;
      text: string;
      persist?: boolean;
      fast?: boolean;
    }>(req);

    if (!text || !text.trim()) {
      return formatError("Missing parameter: text is required");
    }
    if (!target || !target.trim()) {
      return formatError("Missing parameter: target is required");
    }

    const systemInstruction = fast
      ? `You are a low-latency expert translator. Translate the full source text to "${target}" and return only valid JSON with:
- "translated_text": (string) the complete translation
- "detected_language": (string) detected source language code.
No markdown. No alternatives. No commentary.`
      : `You are an expert translator. Translate the text and return a JSON object with the following keys:
- "translated_text": (string) the translation of the source text to the target language "${target}"
- "detected_language": (string) the detected language of the source text (e.g. "en", "es", "fr", "zh", etc.)
- "transliteration": (string or null) the transliteration / pronunciation guide of the translated text (especially if target language uses non-Latin script, otherwise null)
- "alternatives": (array of strings) 2-3 alternative translation options (different tones or contexts)
- "context_notes": (string) contextual advice, grammatical tips, or usage details.

Your entire response must be a single, valid JSON object without markdown wrapping or backticks.`;

    const promptText = `Translate this text from "${source || 'auto-detect'}" to "${target}":\n\n${text}`;

    const generated = await generateTextResult(promptText, systemInstruction, true, !!fast);
    const responseText = generated.text;
    
    // Parse the JSON output from AI using robust safeParseAIJson helper
    const parsedResult = safeParseAIJson<{
      translated_text: string;
      detected_language?: string;
      transliteration?: string | null;
      alternatives?: string[];
      context_notes?: string;
    }>(responseText, {
      translated_text: 'string',
      detected_language: 'string',
      transliteration: 'string',
      alternatives: 'array',
      context_notes: 'string'
    });

    if (fast) {
      parsedResult.alternatives = [];
      parsedResult.context_notes = parsedResult.context_notes || '';
      parsedResult.transliteration = parsedResult.transliteration || null;
    }

    if (!parsedResult.translated_text) {
      parsedResult.translated_text = responseText;
      parsedResult.context_notes = parsedResult.context_notes || "Failed to parse structured meta-information from AI.";
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false } },
    );

    const sourceLanguage = source?.trim() || parsedResult.detected_language || 'auto';
    const targetLanguage = target.trim();
    const shouldPersist = persist !== false;

    if (!shouldPersist) {
      await logUsageEvent(userId, 'translation', text.length, 'characters', {
        source,
        target,
        text_length: text.length,
        provider: 'google',
        model: generated.model,
        persist: false,
      });

      return formatResponse({
        ...parsedResult,
        translation_model: generated.model,
        session_id: null,
        translation_item_id: null,
      });
    }

    const { data: session, error: sessionError } = await supabase
      .from('translation_sessions')
      .insert({
        user_id: userId,
        session_type: 'text',
        source_language: sourceLanguage,
        target_language: targetLanguage,
        title: text.trim().slice(0, 80),
        status: 'completed',
        metadata: {
          translation_provider: 'google',
          translation_model: generated.model,
        },
      })
      .select('id')
      .single();
    if (sessionError || !session) {
      throw new Error(`Failed to save translation session: ${sessionError?.message}`);
    }

    const { data: item, error: itemError } = await supabase
      .from('translation_items')
      .insert({
        session_id: session.id,
        user_id: userId,
        sequence_number: 1,
        source_text: text.trim(),
        translated_text: parsedResult.translated_text,
        transliteration: parsedResult.transliteration || null,
        detected_language: parsedResult.detected_language || sourceLanguage,
        source_language: sourceLanguage,
        target_language: targetLanguage,
        alternatives: parsedResult.alternatives || [],
        context_notes: parsedResult.context_notes || null,
      })
      .select('id')
      .single();
    if (itemError || !item) {
      throw new Error(`Failed to save translated text: ${itemError?.message}`);
    }

    // Log usage: quantity is text length
    await logUsageEvent(userId, 'translation', text.length, 'characters', {
      source,
      target,
      text_length: text.length,
      provider: 'google',
      model: generated.model
    });

    return formatResponse({
      ...parsedResult,
      translation_model: generated.model,
      session_id: session.id,
      translation_item_id: item.id,
    });
  } catch (err) {
    return formatError(err);
  }
});
