// Supabase Edge Function: ai-schedule
// Deno TypeScript Runtime
// Provides secure, server-side chronobiological scheduling via Google Gemini API

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { z } from "https://esm.sh/zod@3.23.8";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ============================================================================
// 1. Zod Schemas for Inbound Input Validation (Strict Capping)
// ============================================================================

const DerivedRoutineSchema = z.object({
  wakeTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).default("06:30"),
  sleepTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).default("22:30"),
  morningPeak: z.object({
    start: z.string(),
    end: z.string(),
  }),
  slump: z.object({
    start: z.string(),
    end: z.string(),
  }),
  secondWind: z.object({
    start: z.string(),
    end: z.string(),
  }),
  caffeineCutoff: z.string().default("14:00"),
  windDownTime: z.string().default("21:30"),
});

const MinimizedTaskSlotSchema = z.object({
  title: z.string().max(120),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  category: z.string().optional(),
});

const BestSlotRequestSchema = z.object({
  action: z.literal("best_slot"),
  taskTitle: z.string().min(1).max(120),
  category: z.enum([
    "deep_work",
    "creative_work",
    "learning",
    "exercise",
    "recovery",
    "meals",
    "administration",
    "personal",
  ]),
  durationMinutes: z.number().int().min(5).max(480),
  currentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  derivedRoutine: DerivedRoutineSchema,
  existingSlots: z.array(MinimizedTaskSlotSchema).max(30).default([]),
});

const ReplanRequestSchema = z.object({
  action: z.literal("replan"),
  triggerReason: z.string().min(1).max(200),
  overdueMinutes: z.number().int().min(1).max(360),
  currentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  derivedRoutine: DerivedRoutineSchema,
  remainingSchedule: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().max(120),
        category: z.string().optional(),
        scheduledStartTime: z.string().optional(),
        scheduledEndTime: z.string().optional(),
        durationMinutes: z.number().optional(),
        priority: z.string().optional(),
      })
    )
    .max(30),
});

const AskRequestSchema = z
  .object({
    action: z.enum(["ask", "command"]),
    prompt: z.string().min(1).max(500).optional(),
    userPrompt: z.string().min(1).max(500).optional(),
    derivedRoutine: DerivedRoutineSchema,
    existingTasks: z
      .array(
        z.object({
          id: z.string().optional(),
          title: z.string().max(120),
          time: z.string().optional(),
          category: z.string().optional(),
        })
      )
      .max(30)
      .default([]),
  })
  .refine(
    (data) => Boolean((data.prompt && data.prompt.trim()) || (data.userPrompt && data.userPrompt.trim())),
    { message: "Either prompt or userPrompt must be provided and non-empty" }
  );

// Union on action type
const RequestPayloadSchema = z.union([
  BestSlotRequestSchema,
  ReplanRequestSchema,
  AskRequestSchema,
]);

// ============================================================================
// 2. Zod Schemas for LLM Output Validation
// ============================================================================

const BestSlotOutputSchema = z.object({
  suggested_start_time: z.string().regex(/^\d{2}:\d{2}$/),
  suggested_end_time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  reason: z.string().min(1).max(300),
});

const ReplanOutputSchema = z.object({
  headline: z.string().max(200),
  overdueText: z.string().max(100),
  suggested_changes: z.array(
    z.object({
      taskId: z.string().optional(),
      title: z.string().max(120),
      originalStartTime: z.string(),
      newStartTime: z.string(),
      reason: z.string().max(300),
      category: z.string().optional(),
      indicator: z.enum(["peak", "slump", "meal", "caffeineCutoff", "secondWind"]),
    })
  ),
});

const AskOutputSchema = z.object({
  actionType: z.enum(["CREATE_TASK", "RESCHEDULE_TASK", "REPLAN", "GENERAL_ADVICE"]),
  message: z.string().max(500),
  createTaskData: z
    .object({
      title: z.string().max(120),
      durationMinutes: z.number().int().min(5).max(480),
      category: z.string(),
      suggestedStartTime: z.string(),
      priority: z.enum(["urgent", "high", "medium", "low"]).optional(),
    })
    .optional(),
  rescheduleData: z
    .object({
      taskQuery: z.string().max(120),
      shiftMinutes: z.number().int(),
    })
    .optional(),
  replanReason: z.string().max(200).optional(),
});

// ============================================================================
// 3. Prompt Construction & System Instructions
// ============================================================================

const CADENCE_SYSTEM_PROMPT = `You are the Cadence Chronobiology Scheduling Engine.
You schedule tasks aligned to human circadian biology and alertness curves.
Honest positioning: Cadence ESTIMATES biological rhythms from daily routine and habits. It is a productivity optimizer, NOT a medical diagnostic tool.

Rules:
1. Deep work & complex problem solving belongs in the Morning Peak or Second Wind peak.
2. Low-energy admin, routine email, and inbox sorting belongs in the Postprandial Slump.
3. Creative work belongs in the Second Wind or late morning.
4. Meals should align with the metabolic midday window.
5. High intensity exercise belongs in the afternoon peak before wind-down.
6. Avoid scheduling demanding tasks during wind-down or after bedtime.
7. Return raw JSON ONLY without any markdown decoration, explanation, or code fences.`;

function buildBestSlotPrompt(payload: z.infer<typeof BestSlotRequestSchema>): string {
  const { taskTitle, category, durationMinutes, derivedRoutine, existingSlots } = payload;
  return `Find the single best starting time slot for this task:
Task: "${taskTitle}"
Category: ${category}
Duration: ${durationMinutes} minutes
Circadian Windows:
- Wake time: ${derivedRoutine.wakeTime}
- Morning Peak Focus: ${derivedRoutine.morningPeak.start} - ${derivedRoutine.morningPeak.end}
- Postprandial Slump: ${derivedRoutine.slump.start} - ${derivedRoutine.slump.end}
- Second Wind Peak: ${derivedRoutine.secondWind.start} - ${derivedRoutine.secondWind.end}
- Caffeine Cutoff: ${derivedRoutine.caffeineCutoff}
- Sleep time: ${derivedRoutine.sleepTime}

Existing Committed Tasks:
${existingSlots.map((s) => `- ${s.title}: ${s.startTime || 'unknown'} to ${s.endTime || 'unknown'}`).join('\n') || 'None'}

Return strictly JSON matching:
{
  "suggested_start_time": "HH:MM",
  "suggested_end_time": "HH:MM",
  "reason": "short explanation citing biological window (e.g. inside peak focus)"
}`;
}

function buildReplanPrompt(payload: z.infer<typeof ReplanRequestSchema>): string {
  const { triggerReason, overdueMinutes, derivedRoutine, remainingSchedule } = payload;
  return `The user experienced a schedule overrun:
Reason: "${triggerReason}" (${overdueMinutes} minutes over).

Circadian Windows:
- Wake: ${derivedRoutine.wakeTime}, Bedtime: ${derivedRoutine.sleepTime}
- Morning Peak: ${derivedRoutine.morningPeak.start} - ${derivedRoutine.morningPeak.end}
- Slump: ${derivedRoutine.slump.start} - ${derivedRoutine.slump.end}
- Second Wind: ${derivedRoutine.secondWind.start} - ${derivedRoutine.secondWind.end}

Remaining Tasks:
${remainingSchedule.map((t) => `- [${t.id || 'id'}] "${t.title}" (${t.category || 'work'}) at ${t.scheduledStartTime || 'unknown'} for ${t.durationMinutes || 30}m`).join('\n')}

Replan remaining tasks by shifting them into appropriate circadian windows without overlapping.
Return strictly JSON matching:
{
  "headline": "${triggerReason}",
  "overdueText": "${overdueMinutes} min over",
  "suggested_changes": [
    {
      "taskId": "task id",
      "title": "task title",
      "originalStartTime": "HH:MM",
      "newStartTime": "HH:MM",
      "reason": "chronobiological reason for shift",
      "category": "category",
      "indicator": "peak" | "slump" | "meal" | "caffeineCutoff" | "secondWind"
    }
  ]
}`;
}

function buildAskPrompt(payload: z.infer<typeof AskRequestSchema>): string {
  const promptText = payload.prompt || payload.userPrompt || "";
  const { derivedRoutine, existingTasks } = payload;
  return `The user gave this scheduling instruction: "${promptText}".

Circadian Windows:
- Wake: ${derivedRoutine.wakeTime}, Bedtime: ${derivedRoutine.sleepTime}
- Peak: ${derivedRoutine.morningPeak.start} - ${derivedRoutine.morningPeak.end}
- Slump: ${derivedRoutine.slump.start} - ${derivedRoutine.slump.end}
- Second Wind: ${derivedRoutine.secondWind.start} - ${derivedRoutine.secondWind.end}

Current Tasks:
${existingTasks.map((t) => `- "${t.title}" at ${t.time || 'unknown'}`).join('\n') || 'None'}

Determine the intended action. Return strictly JSON matching ONE of:
1. Schedule a task:
{
  "actionType": "CREATE_TASK",
  "message": "Confirmation text",
  "createTaskData": {
    "title": "title",
    "durationMinutes": 45,
    "category": "deep_work",
    "suggestedStartTime": "HH:MM",
    "priority": "high"
  }
}
2. Reschedule/delay tasks:
{
  "actionType": "RESCHEDULE_TASK",
  "message": "Confirmation text",
  "rescheduleData": { "taskQuery": "keyword", "shiftMinutes": 30 }
}
3. Replan:
{
  "actionType": "REPLAN",
  "message": "Opening Cadence Replan",
  "replanReason": "reason string"
}
4. General advice:
{
  "actionType": "GENERAL_ADVICE",
  "message": "Circadian guidance response"
}`;
}

// ============================================================================
// 4. Model Call with Fallback & Server-Side Header Auth
// ============================================================================

async function callGeminiWithFallback(apiKey: string, promptText: string): Promise<string> {
  const primaryModel = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
  const fallbacksEnv = Deno.env.get("GEMINI_MODEL_FALLBACKS");
  const fallbackModels = fallbacksEnv
    ? fallbacksEnv.split(",").map((m) => m.trim()).filter(Boolean)
    : ["gemini-2.0-flash", "gemini-1.5-flash", "gemini-1.5-pro"];

  const modelCandidates = [...new Set([primaryModel, ...fallbackModels])];

  let lastError: Error | null = null;

  for (const model of modelCandidates) {
    try {
      // Key is passed strictly in request header 'x-goog-api-key', NEVER in the URL
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

      const payload = {
        system_instruction: {
          parts: [{ text: CADENCE_SYSTEM_PROMPT }],
        },
        contents: [
          {
            parts: [{ text: promptText }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorBody = await res.text();
        const isNotFound = res.status === 404 || errorBody.toLowerCase().includes("not found") || res.status === 503;

        if (isNotFound && modelCandidates.indexOf(model) < modelCandidates.length - 1) {
          console.warn(`[ai-schedule] Model ${model} returned ${res.status}. Falling back to next candidate.`);
          lastError = new Error(`Model ${model} unavailable (${res.status}): ${errorBody}`);
          continue;
        }

        throw new Error(`Gemini API error on model ${model} (${res.status}): ${errorBody}`);
      }

      const responseJson = await res.json();
      const candidateText = responseJson?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!candidateText) {
        throw new Error(`Empty response generated by model ${model}`);
      }

      return candidateText;
    } catch (err: any) {
      lastError = err;
      if (modelCandidates.indexOf(model) < modelCandidates.length - 1) {
        continue;
      }
      break;
    }
  }

  throw lastError || new Error("All Gemini model candidates failed");
}

function cleanMarkdownJson(raw: string): any {
  let cleaned = raw.trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.replace(/^```json\s*/, "").replace(/\s*```$/, "");
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```\s*/, "").replace(/\s*```$/, "");
  }
  return JSON.parse(cleaned);
}

// ============================================================================
// 5. Main Edge Function Request Handler
// ============================================================================

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");

    if (!geminiApiKey || geminiApiKey.trim() === "") {
      return new Response(
        JSON.stringify({ error: "Server configuration error: GEMINI_API_KEY secret not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1. Verify Caller JWT (Strictly reject anonymous and guest requests)
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Missing Authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || (user as any).is_anonymous || user.id === "guest-user-12345" || user.id.startsWith("guest")) {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Anonymous and guest requests are not permitted to use Cadence AI" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Validate Request Body with Zod & Capped Sizes
    const rawBody = await req.json();
    const parseResult = RequestPayloadSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return new Response(
        JSON.stringify({
          error: "Invalid request payload",
          details: parseResult.error.format(),
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const validatedData = parseResult.data;

    // 3. Enforce Per-User Daily Rate Limit via Stored RPC
    const adminClient = createClient(supabaseUrl, supabaseServiceKey || supabaseAnonKey);
    const { data: rateData, error: rateError } = await adminClient.rpc(
      "check_and_increment_ai_rate_limit",
      {
        p_user_id: user.id,
        p_max_daily: 50,
      }
    );

    if (rateError) {
      console.warn("[ai-schedule] Rate limit check warning:", rateError.message);
    } else if (rateData && rateData.length > 0 && !rateData[0].allowed) {
      return new Response(
        JSON.stringify({
          error: "Daily AI scheduling limit reached (50 requests/day). Resets at midnight UTC.",
          remaining: 0,
        }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 4. Construct Prompt Sending ONLY Derived Circadian Features
    let promptText = "";
    if (validatedData.action === "best_slot") {
      promptText = buildBestSlotPrompt(validatedData);
    } else if (validatedData.action === "replan") {
      promptText = buildReplanPrompt(validatedData);
    } else {
      promptText = buildAskPrompt(validatedData);
    }

    // 5. Invoke Gemini with Server-Side Key Header & Multi-Model Fallback
    const rawAiOutput = await callGeminiWithFallback(geminiApiKey, promptText);

    // 6. Parse and Validate Output with Action-Specific Zod Schema
    let parsedJson: any;
    try {
      parsedJson = cleanMarkdownJson(rawAiOutput);
    } catch {
      return new Response(
        JSON.stringify({
          error: "Failed to parse model output as JSON",
          raw: rawAiOutput,
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let validatedOutput: any;
    if (validatedData.action === "best_slot") {
      const outputCheck = BestSlotOutputSchema.safeParse(parsedJson);
      if (!outputCheck.success) {
        return new Response(
          JSON.stringify({
            error: "Model output failed schema validation",
            code: "INVALID_AI_RESPONSE",
            details: outputCheck.error.format(),
          }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      validatedOutput = outputCheck.data;
    } else if (validatedData.action === "replan") {
      const outputCheck = ReplanOutputSchema.safeParse(parsedJson);
      if (!outputCheck.success) {
        return new Response(
          JSON.stringify({
            error: "Model output failed schema validation",
            code: "INVALID_AI_RESPONSE",
            details: outputCheck.error.format(),
          }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      validatedOutput = outputCheck.data;
    } else {
      const outputCheck = AskOutputSchema.safeParse(parsedJson);
      if (!outputCheck.success) {
        return new Response(
          JSON.stringify({
            error: "Model output failed schema validation",
            code: "INVALID_AI_RESPONSE",
            details: outputCheck.error.format(),
          }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      validatedOutput = outputCheck.data;
    }

    // 7. Return Typed Successful Result
    return new Response(
      JSON.stringify({
        success: true,
        data: validatedOutput,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    console.error("[ai-schedule] Unhandled exception:", err);
    return new Response(
      JSON.stringify({
        error: "Internal server error during AI scheduling",
        message: err.message,
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
