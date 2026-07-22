const DEFAULT_OPENROUTER_MODEL = "google/gemini-3.6-flash";
const DEFAULT_OPENROUTER_FAST_MODELS = [
  DEFAULT_OPENROUTER_MODEL,
  "google/gemini-3.5-flash-lite",
  "google/gemini-3.5-flash",
];

export type ServerProviderConfig = {
  elevenLabsDefaultVoiceId: string;
  openRouterModel: string;
};

function readTrimmedEnv(name: string): string | null {
  const value = Deno.env.get(name)?.trim();
  return value || null;
}

export function getOpenRouterModel(): string {
  return readTrimmedEnv("OPENROUTER_MODEL") || DEFAULT_OPENROUTER_MODEL;
}

export function getOpenRouterModels(options: { fast?: boolean } = {}): string[] {
  const configured = getOpenRouterModel();
  if (!options.fast) return [configured];
  return [configured, ...DEFAULT_OPENROUTER_FAST_MODELS.filter((model) => model !== configured)];
}

export function getElevenLabsDefaultVoiceId(): string {
  return readTrimmedEnv("ELEVENLABS_VOICE_ID") || "21m00Tcm4TlvDq8ikWAM";
}

export async function validateServerProviderConfig(getSecret: (name: string) => Promise<string>): Promise<ServerProviderConfig> {
  await Promise.all([
    getSecret("OPENROUTER_API_KEY"),
    getSecret("ELEVENLABS_API_KEY"),
  ]);

  return {
    elevenLabsDefaultVoiceId: getElevenLabsDefaultVoiceId(),
    openRouterModel: getOpenRouterModel(),
  };
}
