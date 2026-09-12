"""
LinkedIn OAuth2 helper — run to mint a new access token (and, if the app is
approved for it, a refresh token).

Usage:
  export LINKEDIN_CLIENT_ID=86o4oyc2kt24ih
  export LINKEDIN_CLIENT_SECRET=<from LinkedIn developer portal>
  python3 scripts/linkedin_auth.py

Requires "http://localhost:8000/callback" to be listed under Authorized
redirect URLs in the LinkedIn app's Auth tab, or the callback 404s.

Scopes: openid/profile are what web/src/lib/platforms/linkedin.ts actually
uses (it resolves identity via /v2/userinfo). The old r_liteprofile scope is
deprecated and now rejected outright.
"""
import http.server
import os
import sys
import threading
import urllib.parse
import urllib.request
import urllib.error
import webbrowser
import json
import secrets

CLIENT_ID = os.environ.get("LINKEDIN_CLIENT_ID")
CLIENT_SECRET = os.environ.get("LINKEDIN_CLIENT_SECRET")
REDIRECT_URI = "http://localhost:8000/callback"
SCOPE = "openid profile w_member_social"

if not CLIENT_ID or not CLIENT_SECRET:
    sys.exit(
        "ERROR: set LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET first.\n"
        "  Client ID is 86o4oyc2kt24ih; the secret is in the LinkedIn\n"
        "  developer portal under the app's Auth tab."
    )

auth_code = None
returned_state = None
STATE = secrets.token_urlsafe(16)


class CallbackHandler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        global auth_code, returned_state
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)

        if "error" in params:
            # LinkedIn reports consent failures here rather than as an HTTP error.
            msg = params.get("error_description", params["error"])[0]
            self.send_response(400)
            self.end_headers()
            self.wfile.write(f"<h1>Auth failed: {msg}</h1>".encode())
            print(f"\nERROR from LinkedIn: {msg}")
            return

        if "code" in params:
            auth_code = params["code"][0]
            returned_state = params.get("state", [None])[0]
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"<h1>Auth complete. You can close this tab.</h1>")
        else:
            self.send_response(400)
            self.end_headers()
            self.wfile.write(b"<h1>Error: no code received</h1>")

    def log_message(self, format, *args):
        pass


def main():
    server = http.server.HTTPServer(("localhost", 8000), CallbackHandler)
    thread = threading.Thread(target=server.handle_request)
    thread.start()

    auth_url = (
        "https://www.linkedin.com/oauth/v2/authorization"
        "?response_type=code"
        f"&client_id={CLIENT_ID}"
        f"&redirect_uri={urllib.parse.quote(REDIRECT_URI)}"
        f"&scope={urllib.parse.quote(SCOPE)}"
        f"&state={STATE}"
    )
    print("Opening browser for LinkedIn auth...")
    print(f"If it doesn't open, visit:\n{auth_url}\n")
    webbrowser.open(auth_url)
    thread.join(timeout=180)

    if not auth_code:
        sys.exit("ERROR: no auth code received within 3 minutes.")
    # Guards against a callback from a different auth attempt.
    if returned_state != STATE:
        sys.exit("ERROR: state mismatch — discarding this response.")

    data = urllib.parse.urlencode({
        "grant_type": "authorization_code",
        "code": auth_code,
        "redirect_uri": REDIRECT_URI,
        "client_id": CLIENT_ID,
        "client_secret": CLIENT_SECRET,
    }).encode()

    req = urllib.request.Request(
        "https://www.linkedin.com/oauth/v2/accessToken",
        data=data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(req) as resp:
            token_data = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        sys.exit(f"ERROR: token exchange failed ({e.code}): {e.read().decode()}")

    access_token = token_data.get("access_token")
    expires_in = token_data.get("expires_in")
    refresh_token = token_data.get("refresh_token")
    refresh_expires_in = token_data.get("refresh_token_expires_in")

    days = round(expires_in / 86400) if expires_in else "?"
    print("\n" + "=" * 70)
    print(f"ACCESS TOKEN (expires in {expires_in}s / ~{days} days)")
    print("=" * 70)
    print(f"LINKEDIN_ACCESS_TOKEN={access_token}")

    if refresh_token:
        rdays = round(refresh_expires_in / 86400) if refresh_expires_in else "?"
        print(f"\nREFRESH TOKEN (valid ~{rdays} days) — app IS approved for refresh.")
        print("Store this too; the cron uses it to renew automatically:")
        print(f"LINKEDIN_REFRESH_TOKEN={refresh_token}")
        print(f"LINKEDIN_CLIENT_ID={CLIENT_ID}")
        print("LINKEDIN_CLIENT_SECRET=<the secret you used>")
    else:
        print("\nNO REFRESH TOKEN returned — this app is not approved for them.")
        print("The access token must be regenerated manually every ~60 days.")
        print("Set LINKEDIN_TOKEN_EXPIRES_AT so the app can warn before it lapses:")

    import datetime
    if expires_in:
        exp = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=expires_in)
        print(f"LINKEDIN_TOKEN_EXPIRES_AT={exp.strftime('%Y-%m-%dT%H:%M:%SZ')}")

    print("\nAdd these to: .env, web/.env.local, and Vercel production.")


if __name__ == "__main__":
    main()
