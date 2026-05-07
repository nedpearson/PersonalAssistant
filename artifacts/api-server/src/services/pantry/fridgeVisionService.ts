/**
 * Fridge vision service.
 *
 * Wraps the OpenAI vision call used by `POST /pantry/scans/analyze-image`.
 * Keeps the prompt + JSON schema parsing in one place so the route handler
 * stays a thin shim over `fridgeScanService.recordScan`.
 *
 * Returns the raw detections (name + confidence + estimated qty/unit/category)
 * plus a one-line human summary. The conf >= 0.7 auto-add gate is enforced
 * downstream by `recordScan`, not here.
 */
import { openai } from "@workspace/integrations-openai-ai-server";
import type { DetectedItemInput } from "./fridgeScanService";

export const VISION_MODEL = "gpt-5.4";

export interface AnalyzeImageResult {
  detectedItems: DetectedItemInput[];
  summary: string | null;
  visionModel: string;
}

const SYSTEM_PROMPT = [
  "You are a computer-vision assistant that identifies food and grocery items in photos of a refrigerator, pantry, or freezer.",
  "Return ONLY items you can clearly see. Do not invent items.",
  "For each item, estimate quantity (an integer count when possible, otherwise 1) and a unit if obvious (e.g. 'oz', 'lbs', 'cups', 'bottle', 'can'). Use null for unit when unsure.",
  "Categorize each item as one of: produce, dairy, meat, seafood, beverage, condiment, bakery, frozen, pantry, snack, other.",
  "Confidence must be a number between 0 and 1 reflecting how sure you are about the identification.",
  "Respond with strict JSON in this shape: {\"summary\": string, \"items\": [{\"name\": string, \"category\": string|null, \"confidence\": number, \"estimatedQuantity\": number|null, \"unit\": string|null}]}.",
  "Keep summary to one sentence describing what's visible (e.g. 'Fridge with milk, eggs, and leafy greens').",
].join(" ");

interface VisionItem {
  name?: unknown;
  category?: unknown;
  confidence?: unknown;
  estimatedQuantity?: unknown;
  unit?: unknown;
}

interface VisionPayload {
  summary?: unknown;
  items?: unknown;
}

function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function clamp01(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

export function parseVisionPayload(raw: string): AnalyzeImageResult {
  let parsed: VisionPayload;
  try {
    parsed = JSON.parse(raw) as VisionPayload;
  } catch {
    return { detectedItems: [], summary: null, visionModel: VISION_MODEL };
  }

  const items: DetectedItemInput[] = [];
  if (Array.isArray(parsed.items)) {
    for (const it of parsed.items as VisionItem[]) {
      const name = asString(it?.name);
      if (!name) continue;
      const conf = asNumber(it?.confidence);
      const qty = asNumber(it?.estimatedQuantity);
      items.push({
        name,
        category: asString(it?.category),
        confidence: conf === null ? null : clamp01(conf),
        estimatedQuantity: qty === null ? null : Math.max(0, qty),
        unit: asString(it?.unit),
      });
    }
  }

  return {
    detectedItems: items,
    summary: asString(parsed.summary),
    visionModel: VISION_MODEL,
  };
}

/**
 * Run OpenAI vision on a base64-encoded image (or data URL) and return
 * structured detections. The caller is responsible for passing the result
 * to `recordScan`. Throws on transport / provider failure — the route
 * maps that to a 502.
 */
export async function analyzeFridgeImage(
  imageBase64: string,
): Promise<AnalyzeImageResult> {
  const dataUrl = imageBase64.startsWith("data:")
    ? imageBase64
    : `data:image/jpeg;base64,${imageBase64}`;

  const completion = await openai.chat.completions.create({
    model: VISION_MODEL,
    max_completion_tokens: 1500,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Identify every food/grocery item visible in this photo and return JSON.",
          },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "";
  return parseVisionPayload(raw);
}
