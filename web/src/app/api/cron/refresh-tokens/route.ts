import { NextRequest, NextResponse } from "next/server";

const GRAPH = "https://graph.facebook.com/v19.0";

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const appId = process.env.FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;
  const vercelToken = process.env.VERCEL_TOKEN;
  const vercelProjectId = process.env.VERCEL_PROJECT_ID;

  if (!vercelToken || !vercelProjectId) {
    return NextResponse.json({ error: "VERCEL_TOKEN or VERCEL_PROJECT_ID not set" }, { status: 400 });
  }

  const results: Record<string, string> = {};

  // Refresh Instagram long-lived tokens (expire every 60 days; the exchange
  // keeps them alive). Each account is a separate credential under a
  // potentially different Meta app, so each refreshes independently — one
  // failing must not stop the other.
  const igAccounts: { name: string; envKey: string; token?: string; appId?: string; appSecret?: string }[] = [
    {
      name: "instagram",
      envKey: "INSTAGRAM_ACCESS_TOKEN",
      token: process.env.INSTAGRAM_ACCESS_TOKEN,
      appId: process.env.INSTAGRAM_APP_ID || appId,
      appSecret: process.env.INSTAGRAM_APP_SECRET || appSecret,
    },
    {
      name: "instagram_metacreation",
      envKey: "INSTAGRAM_METACREATION_ACCESS_TOKEN",
      token: process.env.INSTAGRAM_METACREATION_ACCESS_TOKEN,
      // Falls back to the main app only if the lab account lives under it.
      appId: process.env.INSTAGRAM_METACREATION_APP_ID || process.env.INSTAGRAM_APP_ID || appId,
      appSecret: process.env.INSTAGRAM_METACREATION_APP_SECRET || process.env.INSTAGRAM_APP_SECRET || appSecret,
    },
  ];

  for (const acct of igAccounts) {
    if (!acct.token) {
      results[acct.name] = "skipped (not configured)";
      continue;
    }
    if (!acct.appId || !acct.appSecret) {
      results[acct.name] = "skipped (no app id/secret)";
      continue;
    }
    try {
      const resp = await fetch(
        `${GRAPH}/oauth/access_token?grant_type=fb_exchange_token&client_id=${acct.appId}&client_secret=${acct.appSecret}&fb_exchange_token=${acct.token}`
      );
      if (resp.ok) {
        const { access_token } = await resp.json();
        await updateVercelEnv(vercelToken, vercelProjectId, acct.envKey, access_token);
        results[acct.name] = "refreshed";
      } else {
        results[acct.name] = `failed: ${await resp.text()}`;
      }
    } catch (e) {
      results[acct.name] = `error: ${e instanceof Error ? e.message : "unknown"}`;
    }
  }

  // Facebook uses a permanent page token — no refresh needed
  results.facebook = "skipped (permanent page token)";

  return NextResponse.json({ results });
}

async function updateVercelEnv(token: string, projectId: string, key: string, value: string) {
  const listResp = await fetch(
    `https://api.vercel.com/v9/projects/${projectId}/env`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!listResp.ok) throw new Error(`Failed to list env vars: ${listResp.status}`);
  const { envs } = await listResp.json();
  const existing = envs.find((e: { key: string }) => e.key === key);

  if (existing) {
    const resp = await fetch(
      `https://api.vercel.com/v9/projects/${projectId}/env/${existing.id}`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ value }),
      }
    );
    if (!resp.ok) throw new Error(`Failed to update ${key}: ${resp.status}`);
  } else {
    const resp = await fetch(
      `https://api.vercel.com/v9/projects/${projectId}/env`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ key, value, target: ["production"], type: "encrypted" }),
      }
    );
    if (!resp.ok) throw new Error(`Failed to create ${key}: ${resp.status}`);
  }
}
