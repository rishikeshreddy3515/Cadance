// Supabase Edge Function: google-calendar-sync
// Deno TypeScript Runtime
// Securely fetches Google Calendar events and optionally refreshes expired OAuth access tokens server-side

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface SyncRequest {
  providerToken?: string;
  providerRefreshToken?: string;
  timeMin?: string;
  timeMax?: string;
}

async function refreshGoogleAccessToken(refreshToken: string): Promise<{
  accessToken: string | null;
  expiresIn?: number;
  error?: string;
}> {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");

  if (!clientId || !clientSecret) {
    return {
      accessToken: null,
      error: "Google OAuth refresh credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) not configured on server.",
    };
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    return { accessToken: null, error: `Google token refresh failed (${res.status}): ${errText}` };
  }

  const data = await res.json();
  return {
    accessToken: data.access_token || null,
    expiresIn: typeof data.expires_in === "number" ? data.expires_in : 3500,
  };
}

async function fetchGoogleCalendarItems(accessToken: string, timeMin: string, timeMax: string) {
  const items: any[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 5; page++) {
    const url =
      `https://www.googleapis.com/calendar/v3/calendars/primary/events` +
      `?timeMin=${encodeURIComponent(timeMin)}` +
      `&timeMax=${encodeURIComponent(timeMax)}` +
      `&singleEvents=true&orderBy=startTime&maxResults=250` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      return { response, items };
    }

    const calData = await response.json();
    if (Array.isArray(calData.items)) {
      items.push(...calData.items);
    }
    if (!calData.nextPageToken) {
      return { response, items };
    }
    pageToken = calData.nextPageToken;
  }

  return {
    response: new Response(JSON.stringify({ items }), { status: 200 }),
    items,
  };
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing Authorization header", code: "UNAUTHORIZED" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || (user as any).is_anonymous || user.id.startsWith("guest")) {
      return new Response(
        JSON.stringify({ error: "Authenticated user required", code: "UNAUTHORIZED" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body: SyncRequest = await req.json();
    let activeToken = body.providerToken?.trim() || "";
    let refreshedToken: string | undefined;
    let refreshedExpiresIn: number | undefined;

    if (!activeToken && body.providerRefreshToken) {
      const refreshed = await refreshGoogleAccessToken(body.providerRefreshToken);
      if (refreshed.accessToken) {
        activeToken = refreshed.accessToken;
        refreshedToken = refreshed.accessToken;
        refreshedExpiresIn = refreshed.expiresIn;
      } else {
        return new Response(
          JSON.stringify({
            success: false,
            needsReconnect: true,
            code: "TOKEN_EXPIRED",
            error: refreshed.error || "Google token expired. Please reconnect Google.",
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    if (!activeToken) {
      return new Response(
        JSON.stringify({
          success: false,
          needsReconnect: true,
          code: "NOT_CONNECTED",
          error: "No Google Calendar access token provided.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const now = new Date();
    const defaultMin = new Date(now.getTime() - 12 * 3600 * 1000).toISOString();
    const defaultMax = new Date(now.getTime() + 36 * 3600 * 1000).toISOString();
    const timeMin = body.timeMin || defaultMin;
    const timeMax = body.timeMax || defaultMax;

    let { response: calRes, items } = await fetchGoogleCalendarItems(activeToken, timeMin, timeMax);

    // Retry once via server refresh if access token expired (401)
    if (calRes.status === 401 && body.providerRefreshToken) {
      const refreshed = await refreshGoogleAccessToken(body.providerRefreshToken);
      if (refreshed.accessToken) {
        activeToken = refreshed.accessToken;
        refreshedToken = refreshed.accessToken;
        refreshedExpiresIn = refreshed.expiresIn;
        const retried = await fetchGoogleCalendarItems(activeToken, timeMin, timeMax);
        calRes = retried.response;
        items = retried.items;
      }
    }

    if (calRes.status === 401 || calRes.status === 403) {
      return new Response(
        JSON.stringify({
          success: false,
          needsReconnect: true,
          code: calRes.status === 403 ? "REVOKED" : "TOKEN_EXPIRED",
          error:
            calRes.status === 403
              ? "Google Calendar permission was revoked or insufficient. Reconnect with Google."
              : "Google Calendar access token expired. Please sign in with Google again.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!calRes.ok) {
      const errText = await calRes.text();
      return new Response(
        JSON.stringify({
          success: false,
          code: "GCAL_API_ERROR",
          error: `Google Calendar error ${calRes.status}: ${errText}`,
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        items,
        refreshedToken,
        refreshedExpiresIn,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || "Calendar sync error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
