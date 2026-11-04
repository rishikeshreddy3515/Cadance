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
// 1. Zod Schemas for Input Validation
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
  taskTitle: z.string().min(1).max(200),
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
  existingSlots: z.array(MinimizedTaskSlotSchema).default([]),
});

const ReplanRequestSchema = z.object({
  action: z.literal("replan"),
  triggerReason: z.string().min(1).max(200),
  overdueMinutes: z.number().int().min(1).max(360),
  currentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  derivedRoutine: DerivedRoutineSchema,
  remainingSchedule: z.array(
    z.object({
      id: z.string().optional(),
      title: z.string().max(120),
      category: z.string().optional(),
      scheduledStartTime: z.string().optional(),
      scheduledEndTime: z.string().optional(),
      durationMinutes: z.number().optional(),
      priority: z.string().optional(),
    })
  ),
});

const CommandRequestSchema = z.object({
  action: z.literal("command"),
  userPrompt: z.string().min(1).max(500),
  derivedRoutine: DerivedRoutineSchema,
  existingTasks: z.array(
    z.object({
      id: z.string().optional(),
      title: z.string().max(120),
      time: z.string().optional(),
      category: z.string().optional(),
    })
  ).default([]),
});

const RequestPayloadSchema = z.discriminatedUnion("action", [
  BestSlotRequestSchema,
  ReplanRequestSchema,
  CommandRequestSchema,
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
  headline: z.string(),
  overdueText: z.string(),
  suggested_changes: z.array(
    z.object({
      taskId: z.string().optional(),
      title: z.string(),
      originalStartTime: z.string(),
      newStartTime: z.string(),
      reason: z.string(),
      category: z.string().optional(),
      indicator: z.enum(["peak", "slump", "meal", "caffeineCutoff", "secondWind"]),
    })
  ),
});

const CommandOutputSchema = z.object({
  actionType: z.enum(["CREATE_TASK", "RESCHEDULE_TASK", "REPLAN", "GENERAL_ADVICE"]),
  message: z.string(),
  createTaskData: z
    .object({
      title: z.string(),
      durationMinutes: z.number(),
      category: z.string(),
      suggestedStartTime: z.string(),
      priority: z.enum(["urgent", "high", "medium", "low"]).optional(),
    })
    .optional(),
  rescheduleData: z
    .object({
      taskQuery: z.string(),
      shiftMinutes: z.number(),
    })
    .optional(),
  replanReason: z.string().optional(),
});

// ============================================================================
// 3. Gemini System Prompt & Ordered Fallback Calling
// ============================================================================

const CADENCE_SYSTEM_PROMPT = `You are CADENCE AI, an elite chronobiology and circadian rhythm scheduler.
Your purpose is to schedule and replan human tasks strictly in harmony with their biological circadian energy curves:
- Deep Work ('deep_work') & Learning ('learning'): Strictly align with the user's high-cognitive Energy Peak windows.
- Creative Work ('creative_work'): Best placed in second-wind peak or morning peak.
- Administration ('administration') & Routine tasks: Best placed in post-lunch Circadian Slump window or low-energy afternoon dips.
- Recovery ('recovery'): Rest, walks, and breathwork belong in post-lunch slump or evening wind-down. NEVER delete, overwrite, or eliminate recovery blocks.
- Exercise ('exercise'): Best in late afternoon peak body temperature/strength or early morning.
- Meals ('meals'): Physiological cadence (Breakfast, Lunch, Dinner).
- Personal ('personal'): Evening wind-down.

Always return raw, valid JSON matching the requested schema. Do not include markdown codeblocks or conversational filler.`;

function buildPrompt(data: z.infer<typeof RequestPayloadSchema>): string {
  if (data.action === "best_slot") {
    return `Find the single chronobiologically optimal start time for this task today (${data.currentDate || "today"}):
- Task Title: "${data.taskTitle}"
- Category: "${data.category}"
- Duration: ${data.durationMinutes} minutes

User's Biological Windows:
- Morning Peak Focus: ${data.derivedRoutine.morningPeak.start} - ${data.derivedRoutine.morningPeak.end}
- Post-Lunch Slump: ${data.derivedRoutine.slump.start} - ${data.derivedRoutine.slump.end}
- Second-Wind Focus: ${data.derivedRoutine.secondWind.start} - ${data.derivedRoutine.secondWind.end}
- Caffeine Cutoff: ${data.derivedRoutine.caffeineCutoff}
- Evening Wind-down: ${data.derivedRoutine.windDownTime}

Existing Busy Slots:
${JSON.stringify(data.existingSlots, null, 2)}

Return a JSON object with this exact schema:
{
  "suggested_start_time": "HH:MM",
  "suggested_end_time": "HH:MM",
  "reason": "concise lowercase explanation (e.g., 'inside morning peak', 'placed in second-wind focus', 'buffered after slump')"
}`;
  }

  if (data.action === "replan") {
    return `A scheduling slip occurred: "${data.triggerReason}".
Slip duration: ${data.overdueMinutes} minutes.

User's Biological Windows:
- Morning Peak: ${data.derivedRoutine.morningPeak.start} - ${data.derivedRoutine.morningPeak.end}
- Post-Lunch Slump: ${data.derivedRoutine.slump.start} - ${data.derivedRoutine.slump.end}
- Second-Wind Focus: ${data.derivedRoutine.secondWind.start} - ${data.derivedRoutine.secondWind.end}
- Caffeine Cutoff: ${data.derivedRoutine.caffeineCutoff}
- Evening Wind-down: ${data.derivedRoutine.windDownTime}

Remaining Schedule:
${JSON.stringify(data.remainingSchedule, null, 2)}

Instructions:
1. Shift non-urgent tasks into later compatible windows.
2. Strictly preserve all recovery and meal blocks.
3. Align shifted deep work tasks with the second-wind peak or morning focus.
4. Keep admin tasks in the slump or low-energy window.

Return a JSON object with this exact schema:
{
  "headline": "${data.triggerReason}",
  "overdueText": "${data.overdueMinutes} min over",
  "suggested_changes": [
    {
      "taskId": "id or string",
      "title": "task title",
      "originalStartTime": "HH:MM",
      "newStartTime": "HH:MM",
      "reason": "concise explanation",
      "indicator": "slump" | "peak" | "meal" | "caffeineCutoff" | "secondWind"
    }
  ]
}`;
  }

  // Action: command
  return `The user gave this natural-language command to CADENCE AI:
"${data.userPrompt}"

User's Biological Windows:
- Morning Peak: ${data.derivedRoutine.morningPeak.start} - ${data.derivedRoutine.morningPeak.end}
- Post-Lunch Slump: ${data.derivedRoutine.slump.start} - ${data.derivedRoutine.slump.end}
- Second-Wind Focus: ${data.derivedRoutine.secondWind.start} - ${data.derivedRoutine.secondWind.end}

Existing Tasks:
${JSON.stringify(data.existingTasks, null, 2)}

Determine user intent and return a JSON object with one of the following schemas:
1. Schedule a task:
{
  "actionType": "CREATE_TASK",
  "message": "Friendly confirmation",
  "createTaskData": {
    "title": "task title",
    "durationMinutes": 45,
    "category": "deep_work" | "creative_work" | "learning" | "exercise" | "recovery" | "meals" | "administration" | "personal",
    "suggestedStartTime": "HH:MM",
    "priority": "urgent" | "high" | "medium" | "low"
  }
}
2. Reschedule/delay tasks:
{
  "actionType": "RESCHEDULE_TASK",
  "message": "Friendly confirmation",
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
  "message": "Circadian guidance message"
}`;
}

async function callGeminiWithFallback(apiKey: string, promptText: string): Promise<string> {
  const primaryModel = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
  const modelCandidates = [
    primaryModel,
    "gemini-1.5-flash",
    "gemini-2.0-flash",
    "gemini-1.5-pro",
  ];

  // Remove duplicates while preserving order
  const uniqueModels = [...new Set(modelCandidates)];

  let lastError: Error | null = null;

  for (const model of uniqueModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorBody = await res.text();
        // If model not found (404) or overloaded (503), try next fallback
        if (res.status === 404 || res.status === 503) {
          console.warn(`[ai-schedule] Model ${model} returned ${res.status}. Falling back to next candidate.`);
          lastError = new Error(`Model ${model} unavailable (${res.status}): ${errorBody}`);
          continue;
        }
        throw new Error(`Gemini API error (${res.status}): ${errorBody}`);
      }

      const json = await res.json();
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        throw new Error(`Empty response generated by model ${model}`);
      }

      return rawText;
    } catch (err: any) {
      lastError = err;
      console.warn(`[ai-schedule] Attempt with model ${model} failed:`, err.message);
    }
  }

  throw lastError || new Error("All configured Gemini models failed");
}

function cleanAndParseJson(raw: string): any {
  let cleaned = raw.trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.replace(/^```json\s*/, "").replace(/\s*```$/, "");
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```\s*/, "").replace(/\s*```$/, "");
  }
  return JSON.parse(cleaned);
}

// ============================================================================
// 4. Main Edge Function Request Handler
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
        JSON.stringify({ error: "Server configuration error: GEMINI_API_KEY not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1. Verify Authentication JWT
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
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: "Unauthorized: Invalid session token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Validate Request Body via Zod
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

    // 3. Enforce Per-User Daily Rate Limit (Atomic RPC or Service Role insert)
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
          current_count: rateData[0].current_count,
        }),
        {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": "3600",
          },
        }
      );
    }

    // 4. Construct Prompt & Call Gemini with Fallbacks
    const prompt = buildPrompt(validatedData);
    const rawAiOutput = await callGeminiWithFallback(geminiApiKey, prompt);
    const parsedOutput = cleanAndParseJson(rawAiOutput);

    // 5. Validate AI Output against Action Zod Schema
    let finalResult: any;
    if (validatedData.action === "best_slot") {
      finalResult = BestSlotOutputSchema.parse(parsedOutput);
    } else if (validatedData.action === "replan") {
      finalResult = ReplanOutputSchema.parse(parsedOutput);
    } else {
      finalResult = CommandOutputSchema.parse(parsedOutput);
    }

    // 6. Return Typed Results
    return new Response(
      JSON.stringify({
        success: true,
        action: validatedData.action,
        data: finalResult,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    console.error("[ai-schedule] Unhandled error:", err.message);
    return new Response(
      JSON.stringify({
        error: "AI scheduling failed",
        message: err.message || "Unknown error",
      }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
