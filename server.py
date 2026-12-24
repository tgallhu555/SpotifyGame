import json
import os
import secrets
import sqlite3
import sys
import urllib.parse as urlparse
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import requests
from dotenv import load_dotenv

load_dotenv(override=False)

PORT = int(os.getenv("PORT", "8080"))
PRODUCTION = os.getenv("RAILWAY_ENVIRONMENT") is not None or os.getenv("RENDER") is not None

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


class SessionStore:
    def __init__(self):
        self.database_url = os.getenv("DATABASE_URL")
        self.postgres = bool(self.database_url)
        if self.postgres:
            try:
                import psycopg2
                self.psycopg2 = psycopg2
            except ImportError as exc:
                raise RuntimeError("DATABASE_URL requires psycopg2-binary") from exc
        else:
            self.sqlite_path = os.getenv("SQLITE_PATH", "game_sessions.db")

        self.init()

    def connect(self):
        if self.postgres:
            url = self.database_url
            if url.startswith("postgres://"):
                url = url.replace("postgres://", "postgresql://", 1)
            return self.psycopg2.connect(url)
        return sqlite3.connect(self.sqlite_path)

    def init(self):
        conn = self.connect()
        try:
            cur = conn.cursor()
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    session_id TEXT PRIMARY KEY,
                    access_token TEXT,
                    refresh_token TEXT,
                    oauth_state TEXT
                )
                """
            )
            conn.commit()
        finally:
            conn.close()

    def execute(self, query, params=(), fetch=False):
        conn = self.connect()
        try:
            if self.postgres:
                query = query.replace("?", "%s")
            cur = conn.cursor()
            cur.execute(query, params)
            if fetch:
                return cur.fetchone()
            conn.commit()
        finally:
            conn.close()

    def get(self, session_id):
        row = self.execute(
            "SELECT access_token, refresh_token, oauth_state FROM sessions WHERE session_id = ?",
            (session_id,),
            fetch=True,
        )
        if not row:
            return None
        return {"access_token": row[0], "refresh_token": row[1], "oauth_state": row[2]}

    def create(self, session_id, oauth_state):
        self.execute(
            "INSERT INTO sessions (session_id, access_token, refresh_token, oauth_state) VALUES (?, NULL, NULL, ?)",
            (session_id, oauth_state),
        )

    def set_state(self, session_id, oauth_state):
        self.execute("UPDATE sessions SET oauth_state = ? WHERE session_id = ?", (oauth_state, session_id))

    def set_tokens(self, session_id, access_token, refresh_token):
        self.execute(
            "UPDATE sessions SET access_token = ?, refresh_token = ?, oauth_state = NULL WHERE session_id = ?",
            (access_token, refresh_token, session_id),
        )

    def set_access_token(self, session_id, access_token):
        self.execute(
            "UPDATE sessions SET access_token = ? WHERE session_id = ?",
            (access_token, session_id),
        )


STORE = SessionStore()
APP_TOKEN = {"value": None}


def env(name, default=None):
    value = os.getenv(name, default)
    return value.strip("'\"") if isinstance(value, str) else value


def public_base_url():
    configured = env("PUBLIC_BASE_URL")
    if configured:
        return configured.rstrip("/")
    railway_domain = env("RAILWAY_PUBLIC_DOMAIN")
    if railway_domain:
        return f"https://{railway_domain}"
    return f"http://127.0.0.1:{PORT}"


def redirect_uri():
    return env("SPOTIFY_REDIRECT_URI", f"{public_base_url()}/callback")


def get_app_token():
    if APP_TOKEN["value"]:
        return APP_TOKEN["value"]
    client_id = env("SPOTIFY_CLIENT_ID")
    client_secret = env("SPOTIFY_CLIENT_SECRET")
    if not client_id or not client_secret:
        return None
    response = requests.post(
        "https://accounts.spotify.com/api/token",
        data={"grant_type": "client_credentials"},
        auth=(client_id, client_secret),
        timeout=10,
    )
    if response.status_code != 200:
        return None
    APP_TOKEN["value"] = response.json().get("access_token")
    return APP_TOKEN["value"]


def refresh_user_token(session_id, refresh_token):
    client_id = env("SPOTIFY_CLIENT_ID")
    client_secret = env("SPOTIFY_CLIENT_SECRET")
    response = requests.post(
        "https://accounts.spotify.com/api/token",
        data={
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
            "client_id": client_id,
            "client_secret": client_secret,
        },
        timeout=10,
    )
    if response.status_code != 200:
        return None
    data = response.json()
    access_token = data.get("access_token")
    STORE.set_access_token(session_id, access_token)
    return access_token


def spotify_request(session_id, access_token, refresh_token, url, params=None):
    headers = {"Authorization": f"Bearer {access_token}"}
    response = requests.get(url, headers=headers, params=params, timeout=15)
    if response.status_code == 401 and refresh_token:
        access_token = refresh_user_token(session_id, refresh_token)
        if access_token:
            response = requests.get(
                url,
                headers={"Authorization": f"Bearer {access_token}"},
                params=params,
                timeout=15,
            )
    return response


class GameServerHandler(SimpleHTTPRequestHandler):
    def session_id(self):
        cookies = SimpleCookie()
        cookies.load(self.headers.get("Cookie", ""))
        if "spotify_game_session" not in cookies:
            return None
        return cookies["spotify_game_session"].value

    def set_session_cookie(self, session_id):
        secure = "; Secure" if PRODUCTION else ""
        self.send_header(
            "Set-Cookie",
            f"spotify_game_session={session_id}; HttpOnly; SameSite=Lax; Path=/; Max-Age={60*60*24*30}{secure}",
        )

    def do_GET(self):
        parsed_url = urlparse.urlparse(self.path)
        path = parsed_url.path

        if path == "/api/login":
            client_id = env("SPOTIFY_CLIENT_ID")
            if not client_id:
                self.send_error_json(400, "SPOTIFY_CLIENT_ID missing")
                return
            session_id = self.session_id() or secrets.token_urlsafe(32)
            state = secrets.token_urlsafe(24)
            if STORE.get(session_id):
                STORE.set_state(session_id, state)
            else:
                STORE.create(session_id, state)
            auth_url = "https://accounts.spotify.com/authorize?" + urlparse.urlencode({
                "client_id": client_id,
                "response_type": "code",
                "redirect_uri": redirect_uri(),
                "scope": "user-top-read",
                "state": state,
            })
            self.send_response(302)
            self.set_session_cookie(session_id)
            self.send_header("Location", auth_url)
            self.end_headers()
            return

        if path == "/callback":
            session_id = self.session_id()
            session = STORE.get(session_id) if session_id else None
            query = urlparse.parse_qs(parsed_url.query)
            code = query.get("code", [None])[0]
            state = query.get("state", [None])[0]
            if not session or not state or state != session["oauth_state"]:
                self.send_error_json(400, "Invalid OAuth state")
                return
            if not code:
                self.send_error_json(400, "Authorization code missing")
                return
            response = requests.post(
                "https://accounts.spotify.com/api/token",
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "redirect_uri": redirect_uri(),
                    "client_id": env("SPOTIFY_CLIENT_ID"),
                    "client_secret": env("SPOTIFY_CLIENT_SECRET"),
                },
                timeout=10,
            )
            if response.status_code != 200:
                self.send_error_json(500, "Spotify token exchange failed")
                return
            data = response.json()
            STORE.set_tokens(
                session_id,
                data.get("access_token"),
                data.get("refresh_token"),
            )
            self.send_response(302)
            self.send_header("Location", "/")
            self.end_headers()
            return

        if path == "/api/status":
            session = STORE.get(self.session_id()) if self.session_id() else None
            self.send_json({
                "logged_in": bool(session and session["access_token"]),
                "has_credentials": bool(env("SPOTIFY_CLIENT_ID") and env("SPOTIFY_CLIENT_SECRET")),
            })
            return

        if path == "/api/game-data":
            mode = urlparse.parse_qs(parsed_url.query).get("mode", ["global"])[0]
            tracks = []
            if mode == "personal":
                session = STORE.get(self.session_id()) if self.session_id() else None
                if not session or not session["access_token"]:
                    self.send_error_json(401, "Personal mode requires Spotify login")
                    return
                response = spotify_request(
                    self.session_id(),
                    session["access_token"],
                    session["refresh_token"],
                    "https://api.spotify.com/v1/me/top/tracks",
                    {"limit": 50},
                )
                if response.status_code == 200:
                    tracks = response.json().get("items", [])
            else:
                token = get_app_token()
                if not token:
                    self.send_error_json(500, "Spotify application credentials not configured")
                    return
                query = {"80s": "year:1980-1989", "90s": "year:1990-1999"}.get(mode, "pop")
                tracks = self.fetch_search_tracks(query, token)

            if not tracks:
                self.send_error_json(500, "Could not fetch tracks from Spotify")
                return

            game_deck = []
            for track in tracks:
                tid = track.get("id")
                if not tid:
                    continue
                album = track.get("album", {})
                images = album.get("images", [])
                artists = ", ".join([artist["name"] for artist in track.get("artists", [])])
                release_date = album.get("release_date", "")
                try:
                    release_year = int(release_date.split("-")[0])
                except (ValueError, AttributeError):
                    release_year = 0
                game_deck.append({
                    "id": tid,
                    "name": track.get("name"),
                    "artist": artists,
                    "album": album.get("name"),
                    "image": images[0]["url"] if images else "/placeholder-album.png",
                    "preview_url": track.get("preview_url"),
                    "spotify_url": track.get("external_urls", {}).get("spotify"),
                    "features": {
                        "duration": track.get("duration_ms", 0),
                        "year": release_year,
                        "album_tracks": album.get("total_tracks", 0),
                    },
                })
            self.send_json(game_deck)
            return

        return super().do_GET()

    def fetch_search_tracks(self, query, token):
        tracks = []
        headers = {"Authorization": f"Bearer {token}"}
        for offset in [0, 10, 20, 30]:
            response = requests.get(
                "https://api.spotify.com/v1/search",
                headers=headers,
                params={"q": query, "type": "track", "limit": 10, "offset": offset},
                timeout=15,
            )
            if response.status_code != 200:
                break
            tracks.extend(response.json().get("tracks", {}).get("items", []))
        return tracks

    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode("utf-8"))

    def send_error_json(self, status, message):
        self.send_json({"error": message}, status=status)


def main():
    server_address = ("0.0.0.0", PORT)
    httpd = ThreadingHTTPServer(server_address, GameServerHandler)
    print(f"Spotify Web Game running on port {PORT}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
