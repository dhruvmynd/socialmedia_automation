import { NextResponse } from "next/server";
import { validateSession } from "@/lib/auth";
import { loadSettings } from "@/lib/settings";

/** Live-check the LinkedIn token. Returns extra status fields for the UI.
 *  Failures here must never break the platforms list, so network errors fall
 *  through as "unknown" rather than throwing. */
async function probeLinkedIn(token: string): Promise<{ valid?: boolean; warning?: string }> {
  if (!token) return {};
  try {
    const resp = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (resp.ok) {
      const expiresAt = process.env.LINKEDIN_TOKEN_EXPIRES_AT;
      if (expiresAt) {
        const daysLeft = Math.round((new Date(expiresAt).getTime() - Date.now()) / 86400000);
        if (daysLeft <= 14) {
          return { valid: true, warning: `Token expires in ${daysLeft} day(s) — regenerate soon.` };
        }
      }
      return { valid: true };
    }
    return { valid: false, warning: "Token expired or invalid — posts will fail. Re-run scripts/linkedin_auth.py." };
  } catch {
    return {};
  }
}

export async function GET() {
  if (!(await validateSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const settings = loadSettings();

  const platforms = [
    {
      id: "mastodon",
      name: "Mastodon",
      connected: !!settings.mastodon.accessToken,
      instance: settings.mastodon.apiBaseUrl,
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      connected: !!settings.linkedin.accessToken,
      // LinkedIn tokens expire (60 days, no permanent option), so a token
      // merely *existing* says nothing about whether it works. Probe it —
      // otherwise an expired token shows as "connected" while every post
      // fails, which is exactly what happened for ~6 weeks.
      ...(await probeLinkedIn(settings.linkedin.accessToken)),
    },
    {
      id: "facebook",
      name: "Facebook",
      connected: !!settings.facebook.accessToken && !!settings.facebook.pageId,
    },
    {
      id: "instagram",
      name: "Instagram",
      connected: !!settings.instagram.accessToken && !!settings.instagram.accountId,
    },
  ];

  return NextResponse.json(platforms);
}
