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
  const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    auth: { persistSession: false },
  });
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

  const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });
  const { data, error } = await client.rpc("get_decrypted_secret", { secret_name: name });
  if (error || !data) throw new Error(`${name} is not configured in Supabase environment or vault`);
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

const MEDIA_BUCKET = "media";
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const RETRYABLE_PROVIDER_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function audioExtension(file: File): string {
  if (file.type.includes("webm")) return "webm";
  if (file.type.includes("wav")) return "wav";
  if (file.type.includes("mp4") || file.type.includes("m4a")) return "m4a";
  if (file.type.includes("ogg")) return "ogg";
  return "mp3";
}

function isRetryableProviderError(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes("tls handshake") ||
    message.includes("eof") ||
    message.includes("connection reset") ||
    message.includes("network") ||
    message.includes("temporarily unavailable")
  );
}

async function callElevenLabsSpeechToSpeech(
  apiBaseUrl: string,
  apiKey: string,
  voiceId: string,
  file: File,
): Promise<Response> {
  const url = `${apiBaseUrl}/v1/speech-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128&optimize_streaming_latency=3`;
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const voiceForm = new FormData();
      voiceForm.append("audio", file, file.name || "input-audio");
      voiceForm.append("model_id", "eleven_multilingual_sts_v2");
      voiceForm.append("remove_background_noise", "false");
      voiceForm.append("voice_settings", JSON.stringify({
        stability: 0.5,
        similarity_boost: 0.8,
        use_speaker_boost: true,
      }));

      const response = await fetch(url, {
        method: "POST",
        headers: { "xi-api-key": apiKey },
        body: voiceForm,
      });

      if (response.ok) return response;

      const errorText = await response.text();
      const error = new Error(`ElevenLabs Voice Changer failed (${response.status}): ${errorText}`);
      lastError = error;
      if (!RETRYABLE_PROVIDER_STATUSES.has(response.status) || attempt === 2) throw error;
    } catch (error) {
      lastError = error;
      if (!isRetryableProviderError(error) || attempt === 2) throw error;
    }

    await new Promise((resolve) => setTimeout(resolve, 350 + attempt * 500));
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("ElevenLabs voice conversion failed after retries");
}

Deno.serve(async (req) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  try {
    const userId = await verifyUser(req);
    checkRateLimit(userId, 20, 60_000);

    const [apiKey, apiBaseUrl] = await Promise.all([
      getSecret("ELEVENLABS_API_KEY"),
      getSecret("ELEVENLABS_API_BASE_URL").catch(() => "https://api.elevenlabs.io"),
    ]);

    if (!(req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      return formatError("Invalid Content-Type. Must be multipart/form-data");
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const voiceId = formData.get("voice_id")?.toString().trim();
    const saveToStorage = formData.get("save_to_storage")?.toString() !== "false";
    const requestedSessionId = formData.get("session_id")?.toString().trim();

    if (!(file instanceof File)) return formatError("Missing parameter: 'file' is required");
    if (!voiceId) return formatError("Missing parameter: 'voice_id' is required");
    if (file.size === 0) return formatError("The recorded audio file is empty");
    if (file.size > MAX_AUDIO_BYTES) return formatError("Audio file exceeds the 20MB limit");

    const voiceResponse = await callElevenLabsSpeechToSpeech(apiBaseUrl, apiKey, voiceId, file);

    const sourceText = "Voice conversion";
    const languageCode = "und";

    if (!saveToStorage) {
      await logUsageEvent(userId, "voice_change", file.size, "bytes", {
        target_voice_id: voiceId,
        streaming: true,
      });

      return new Response(voiceResponse.body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "audio/mpeg",
          "Cache-Control": "no-store",
        },
      });
    }

    const audioBuffer = await voiceResponse.arrayBuffer();

    await logUsageEvent(userId, "voice_change", file.size, "bytes", {
      target_voice_id: voiceId,
      output_size_bytes: audioBuffer.byteLength,
    });

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    let sessionId = requestedSessionId || "";
    if (sessionId) {
      const { data: session } = await supabase
        .from("translation_sessions")
        .select("id,user_id")
        .eq("id", sessionId)
        .maybeSingle();
      if (!session || session.user_id !== userId) {
        return formatError("Voice-change session was not found for this user", 404);
      }
    } else {
      const { data: session, error } = await supabase
        .from("translation_sessions")
        .insert({
          user_id: userId,
          session_type: "voice_change",
          source_language: languageCode,
          target_language: languageCode,
          title: `Accent and voice change: ${sourceText.slice(0, 60)}`,
          status: "completed",
          metadata: { provider: "elevenlabs", target_voice_id: voiceId },
        })
        .select("id")
        .single();
      if (error || !session) throw new Error(`Failed to create voice-change session: ${error?.message}`);
      sessionId = session.id;
    }

    const inputPath = `voice_inputs/${userId}/${crypto.randomUUID()}.${audioExtension(file)}`;
    const outputPath = `voice_outputs/${userId}/${crypto.randomUUID()}.mp3`;
    const outputBlob = new Blob([audioBuffer], { type: "audio/mpeg" });

    const [{ error: inputError }, { error: outputError }] = await Promise.all([
      supabase.storage.from(MEDIA_BUCKET).upload(inputPath, file, {
        contentType: file.type || "audio/mpeg",
        cacheControl: "3600",
        upsert: false,
      }),
      supabase.storage.from(MEDIA_BUCKET).upload(outputPath, outputBlob, {
        contentType: "audio/mpeg",
        cacheControl: "3600",
        upsert: false,
      }),
    ]);
    if (inputError || outputError) {
      throw new Error(`Failed to save voice-change audio: ${inputError?.message || outputError?.message}`);
    }

    const { error: mediaError } = await supabase.from("media_assets").insert([
      {
        user_id: userId,
        session_id: sessionId,
        media_kind: "voice_input",
        bucket: MEDIA_BUCKET,
        path: inputPath,
        mime_type: file.type || "audio/mpeg",
        size_bytes: file.size,
        retention_policy: "session",
      },
      {
        user_id: userId,
        session_id: sessionId,
        media_kind: "voice_output",
        bucket: MEDIA_BUCKET,
        path: outputPath,
        mime_type: "audio/mpeg",
        size_bytes: outputBlob.size,
        retention_policy: "session",
      },
    ]);
    if (mediaError) throw new Error(`Failed to save media records: ${mediaError.message}`);

    // Query sequence number dynamically to support multiple turns in same session
    let sequenceNumber = 1;
    const { data: lastItem } = await supabase
      .from("translation_items")
      .select("sequence_number")
      .eq("session_id", sessionId)
      .order("sequence_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastItem) {
      sequenceNumber = lastItem.sequence_number + 1;
    }

    const { error: itemError } = await supabase.from("translation_items").insert({
      session_id: sessionId,
      user_id: userId,
      speaker_id: "user",
      sequence_number: sequenceNumber,
      source_text: sourceText,
      translated_text: sourceText,
      detected_language: languageCode,
      source_language: languageCode,
      target_language: languageCode,
      source_audio_path: inputPath,
      generated_audio_path: outputPath,
      context_notes: `Converted with ElevenLabs voice ${voiceId}`,
    });
    if (itemError) throw new Error(`Failed to save voice-change history: ${itemError.message}`);

    const [{ data: inputUrl }, { data: outputUrl }] = await Promise.all([
      supabase.storage.from(MEDIA_BUCKET).createSignedUrl(inputPath, 86_400),
      supabase.storage.from(MEDIA_BUCKET).createSignedUrl(outputPath, 86_400),
    ]);

    return formatResponse({
      url: outputUrl?.signedUrl || null,
      filePath: outputPath,
      mediaAssetId: null,
      sessionId,
      sourceAudioUrl: inputUrl?.signedUrl || null,
      sourceText,
    });
  } catch (error) {
    return formatError(error);
  }
});
