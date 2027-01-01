import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://www.especialistaempele.com.br",
  "https://especialistaempele.com.br",
]);
const BOT_UA = /bot|crawler|spider|slurp|headless|preview|facebookexternalhit|whatsapp|telegrambot|google-inspectiontool|lighthouse|pagespeed|uptime|monitoring/i;

function localDay(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}

async function digest(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  const corsHeaders = {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://www.especialistaempele.com.br",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: corsHeaders });

  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ ok: false }, 405);
  if (!ALLOWED_ORIGINS.has(origin)) return respond({ ok: false }, 403);

  const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 500);
  if (userAgent.length < 12 || BOT_UA.test(userAgent)) return respond({ ok: true, recorded: false, reason: "filtered" });

  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const ip = req.headers.get("cf-connecting-ip") ?? forwarded.split(",")[0].trim();
  if (!ip) return respond({ ok: true, recorded: false, reason: "no-client-network" });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return respond({ ok: false }, 503);

  try {
    let payload: { event_type?: string; product_id?: string } = {};
    try { payload = await req.json(); } catch { return respond({ ok: false }, 400); }
    const eventType = payload.event_type === "product" ? "product" : "page";
    const productId = typeof payload.product_id === "string" ? payload.product_id : null;
    if (eventType === "product" && (!productId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId))) {
      return respond({ ok: false }, 400);
    }
    if (eventType === "page" && productId) return respond({ ok: false }, 400);

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    if (eventType === "product") {
      const { data: product, error: productError } = await admin
        .from("catalog_products").select("id").eq("id", productId).eq("published", true).maybeSingle();
      if (productError || !product) return respond({ ok: true, recorded: false, reason: "product-unavailable" });
    }

    const now = new Date();
    const bucket = Math.floor(now.getTime() / (30 * 60 * 1000));
    const day = localDay(now);
    const fingerprint = ip + "|" + userAgent;
    const scope = eventType + "|" + (productId ?? "showroom");
    const dedupeHash = await digest(serviceKey, scope + "|" + fingerprint + "|" + bucket);
    const visitorHash = await digest(serviceKey, scope + "|" + fingerprint + "|" + day);

    const { error } = await admin.from("showroom_visit_events").insert({
      viewed_at: now.toISOString(),
      dedupe_hash: dedupeHash,
      visitor_hash: visitorHash,
      event_type: eventType,
      product_id: productId,
    });
    if (error && error.code !== "23505") {
      console.error("showroom visit insert failed", error.code);
      return respond({ ok: false }, 500);
    }
    return respond({ ok: true, recorded: !error });
  } catch (error) {
    console.error("showroom counter error", String(error));
    return respond({ ok: false }, 500);
  }
});
