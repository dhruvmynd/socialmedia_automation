export interface InstagramAccount {
  accessToken: string;
  accountId: string;
  /** Human-readable handle, for error messages and the Settings page. */
  label: string;
}

export interface PlatformSettings {
  mastodon: {
    accessToken: string;
    apiBaseUrl: string;
  };
  linkedin: {
    accessToken: string;
    organizationId: string;
  };
  facebook: {
    accessToken: string;
    pageId: string;
  };
  instagram: InstagramAccount;
}

/** Instagram is the one platform with more than one real destination, so the
 *  spreadsheet's Account column picks between these. Every other platform has
 *  a single fixed account and ignores the column entirely.
 *
 *  `philippe` is the default when the Account cell is blank, which keeps every
 *  pre-existing sheet row publishing exactly where it always did. */
export const INSTAGRAM_ACCOUNTS = ["philippe", "metacreation"] as const;
export type InstagramAccountKey = (typeof INSTAGRAM_ACCOUNTS)[number];

export const DEFAULT_INSTAGRAM_ACCOUNT: InstagramAccountKey = "philippe";

/** Spellings the spreadsheet picks up in practice. Normalized on read so a
 *  near-miss routes correctly instead of silently publishing to the wrong
 *  account — the one failure mode that can't be undone, since the Instagram
 *  API cannot delete posts. */
const ACCOUNT_ALIASES: Record<string, InstagramAccountKey> = {
  phil: "philippe",
  philip: "philippe",
  phillipe: "philippe",
  philippe: "philippe",
  pasquier: "philippe",
  pass_phil: "philippe",
  "@pass_phil": "philippe",
  personal: "philippe",
  metacreation: "metacreation",
  metacreationlab: "metacreation",
  "metacreation lab": "metacreation",
  "meta creation": "metacreation",
  metacreatiom: "metacreation",
  lab: "metacreation",
  "@metacreationlab": "metacreation",
};

/** Resolve a raw Account cell to a known key. Returns null for a non-empty
 *  value we don't recognize, so the caller can fail loudly rather than guess. */
export function resolveInstagramAccount(raw: string | undefined): InstagramAccountKey | null {
  const key = String(raw ?? "").trim().toLowerCase();
  if (!key) return DEFAULT_INSTAGRAM_ACCOUNT;
  if ((INSTAGRAM_ACCOUNTS as readonly string[]).includes(key)) return key as InstagramAccountKey;
  return ACCOUNT_ALIASES[key] ?? null;
}

function instagramAccount(which: InstagramAccountKey): InstagramAccount {
  if (which === "metacreation") {
    return {
      accessToken: process.env.INSTAGRAM_METACREATION_ACCESS_TOKEN || "",
      accountId: process.env.INSTAGRAM_METACREATION_ACCOUNT_ID || "",
      label: "@metacreationlab",
    };
  }
  return {
    accessToken: process.env.INSTAGRAM_ACCESS_TOKEN || "",
    accountId: process.env.INSTAGRAM_ACCOUNT_ID || "",
    label: "@pass_phil",
  };
}

export function loadSettings(account: InstagramAccountKey = DEFAULT_INSTAGRAM_ACCOUNT): PlatformSettings {
  return {
    mastodon: {
      accessToken: process.env.MASTODON_ACCESS_TOKEN || "",
      apiBaseUrl: process.env.MASTODON_API_BASE_URL || "https://mastodon.social",
    },
    linkedin: {
      accessToken: process.env.LINKEDIN_ACCESS_TOKEN || "",
      organizationId: process.env.LINKEDIN_ORGANIZATION_ID || "",
    },
    facebook: {
      accessToken: process.env.FACEBOOK_ACCESS_TOKEN || "",
      pageId: process.env.FACEBOOK_PAGE_ID || "",
    },
    instagram: instagramAccount(account),
  };
}

/** Which Instagram accounts actually have credentials configured. Used by the
 *  Settings page and to fail early with a useful message. */
export function configuredInstagramAccounts(): Record<InstagramAccountKey, boolean> {
  return {
    philippe: !!instagramAccount("philippe").accessToken && !!instagramAccount("philippe").accountId,
    metacreation: !!instagramAccount("metacreation").accessToken && !!instagramAccount("metacreation").accountId,
  };
}
