import {
  checkRateLimit,
  formatError,
  formatResponse,
  handleCors,
  logUsageEvent,
  requestOpenRouterVision,
  safeParseAIJson,
  verifyUser,
} from "../shared/index.ts";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

type VisualMode = "medical" | "coin" | "rock" | "plant" | "essay";

type VisualSection = {
  title: string;
  icon: string;
  accent: string;
  bullets: string[];
};

type VisualResult = {
  mode: VisualMode;
  title: string;
  subtitle: string;
  confidence?: number;
  summary: string;
  sections: VisualSection[];
  disclaimer?: string;
  extractedText?: string;
  essay?: string;
};

const VALID_MODES = new Set<VisualMode>(["medical", "coin", "rock", "plant", "essay"]);

const MODE_CONFIG: Record<VisualMode, {
  label: string;
  accent: string;
  icon: string;
  prompt: string;
  disclaimer?: string;
}> = {
  medical: {
    label: "Skin visual guide",
    accent: "#7C5CE6",
    icon: "medical-outline",
    prompt: `Identify visible skin observations only. Do not diagnose. Return likely visual category, visible signs, common non-emergency possibilities, general care tips, and urgent red flags. Never claim certainty. Include a healthcare disclaimer.`,
    disclaimer:
      "This AI result is general visual information only and is not a medical diagnosis. Consult a qualified healthcare professional for persistent, spreading, painful, severe, or concerning symptoms.",
  },
  coin: {
    label: "Coin identifier",
    accent: "#D69E2E",
    icon: "disc-outline",
    prompt: `Identify the coin from visible text, symbols, denomination, country, year, material, and design clues. Include value guidance only as an approximate collector/circulation note. Never guarantee authenticity or market value.`,
  },
  rock: {
    label: "Rock identifier",
    accent: "#7C6CD0",
    icon: "diamond-outline",
    prompt: `Identify the rock or mineral from visible color, grain, texture, layers, sparkle, fracture, and context. Include likely composition, formation, common uses, similar rocks, and uncertainty. Recommend lab/professional testing when needed.`,
    disclaimer:
      "Visual rock identification is approximate. Professional or laboratory testing may be required for accurate geological identification.",
  },
  plant: {
    label: "Plant identifier",
    accent: "#39A96B",
    icon: "leaf-outline",
    prompt: `Identify the plant from visible leaves, stem, flowers, fruit, growth habit, and environment. Include common/scientific name when likely, care basics, edible/toxic caution, similar plants, and uncertainty. Do not encourage consumption from image-only identification.`,
    disclaimer:
      "Do not consume a plant based only on AI identification. Some toxic plants closely resemble edible species. Confirm with a qualified local expert.",
  },
  essay: {
    label: "Essay scanner",
    accent: "#5B8DEF",
    icon: "create-outline",
    prompt: `Extract readable question/topic text from the image. Then write a helpful student-facing draft or outline if the task is clear. Keep it original, readable, and responsible. Include a reminder to review, fact-check, and add personal ideas before submission.`,
    disclaimer:
      "Use this as writing support, not as a substitute for your own work. Review, fact-check, and add your own examples before submitting.",
  },
};

function normalizeMode(value: unknown): VisualMode {
  const mode = String(value || "").trim().toLowerCase();
  if (VALID_MODES.has(mode as VisualMode)) return mode as VisualMode;
  throw new Error("Unsupported visual analysis mode.");
}

function toConfidence(value: unknown): number | undefined {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return undefined;
  return Math.max(0, Math.min(100, numeric <= 1 ? Math.round(numeric * 100) : Math.round(numeric)));
}

function normalizeSections(raw: unknown, mode: VisualMode): VisualSection[] {
  const config = MODE_CONFIG[mode];
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((section) => section && typeof section === "object")
    .map((section: any): VisualSection => ({
      title: String(section.title || "").trim(),
      icon: String(section.icon || config.icon).trim(),
      accent: String(section.accent || config.accent).trim(),
      bullets: Array.isArray(section.bullets)
        ? section.bullets.map((bullet: unknown) => String(bullet).trim()).filter(Boolean).slice(0, 6)
        : [],
    }))
    .filter((section) => section.title.length > 0 && section.bullets.length > 0)
    .slice(0, 6);
}

function normalizeVisualResult(raw: any, mode: VisualMode): VisualResult {
  const config = MODE_CONFIG[mode];
  const sections = normalizeSections(raw?.sections, mode);
  const title = String(raw?.title || "").trim();
  const summary = String(raw?.summary || "").trim();

  if (!title || !summary || sections.length === 0) {
    throw new Error("Invalid visual analysis response.");
  }

  return {
    mode,
    title: title.slice(0, 120),
    subtitle: String(raw?.subtitle || config.label).trim().slice(0, 160),
    confidence: toConfidence(raw?.confidence),
    summary: summary.slice(0, 900),
    sections,
    disclaimer: String(raw?.disclaimer || config.disclaimer || "").trim() || undefined,
    extractedText: raw?.extractedText || raw?.extracted_text
      ? String(raw.extractedText || raw.extracted_text).trim().slice(0, 3000)
      : undefined,
    essay: raw?.essay ? String(raw.essay).trim().slice(0, 6000) : undefined,
  };
}

function schemaPrompt(mode: VisualMode): string {
  const config = MODE_CONFIG[mode];
  return `You are YSnap's secure visual analysis service.
Return exactly one valid JSON object. No markdown. No prose outside JSON.
Mode: ${mode} (${config.label})

Task rules:
${config.prompt}
- If the image is unclear, say what is uncertain instead of inventing facts.
- Base every claim only on visible evidence.
- Keep the output concise enough for a mobile UI.
- Prefer practical, user-facing language.

Required JSON shape:
{
  "title": "short result title",
  "subtitle": "short context line",
  "confidence": 0,
  "summary": "2-4 sentence summary",
  "sections": [
    {
      "title": "section title",
      "icon": "${config.icon}",
      "accent": "${config.accent}",
      "bullets": ["specific bullet", "specific bullet"]
    }
  ],
  "disclaimer": "optional safety note",
  "extractedText": "essay mode only, otherwise optional",
  "essay": "essay mode only, otherwise optional"
}`;
}

Deno.serve(async (req) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  try {
    const userId = await verifyUser(req);
    checkRateLimit(userId, 18, 60_000);

    if (!(req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      return formatError("Invalid Content-Type. Must be multipart/form-data");
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const mode = normalizeMode(formData.get("ar_scan_mode") || formData.get("scan_mode") || formData.get("mode"));

    if (!(file instanceof File)) return formatError("Missing parameter: 'file' is required");
    if (!file.type.startsWith("image/")) return formatError(`Unsupported image type: ${file.type}`);
    if (file.size === 0) return formatError("The selected image is empty");
    if (file.size > MAX_IMAGE_BYTES) return formatError("Image exceeds the 10MB limit");

    const imageBytes = new Uint8Array(await file.arrayBuffer());
    const prompt = schemaPrompt(mode);

    const generated = await requestOpenRouterVision({
      imageBytes,
      mimeType: file.type,
      prompt,
      jsonMode: true,
      userId,
      maxTokens: mode === "essay" ? 3200 : 1800,
    });

    const parsed = safeParseAIJson<VisualResult>(generated.text, {
      title: "string",
      mode: "string",
      subtitle: "string",
      confidence: "any",
      summary: "string",
      sections: "any",
      disclaimer: "string",
      extractedText: "string",
      essay: "string",
    });
    const normalized = normalizeVisualResult(parsed, mode);

    await logUsageEvent(userId, "image_analysis", 1, "image", {
      feature: "visual_analyse",
      mode,
      model: generated.model,
      section_count: normalized.sections.length,
    });

    return formatResponse({
      ar_result: normalized,
      analysis_model: generated.model,
    });
  } catch (error) {
    return formatError(error);
  }
});
