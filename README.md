# Spotify Game

A browser-based Spotify “Higher or Lower” game with global tracks and
per-user Spotify login.

## Local use

1. Install dependencies: `pip install -r requirements.txt`
2. Set `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and
   `SPOTIFY_REDIRECT_URI` locally.
3. Run `python server.py`.
4. Open `http://127.0.0.1:8080/`.

## Railway

1. Add a PostgreSQL service and reference `DATABASE_URL` in the web service.
2. Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`.
3. Generate the public domain and set `PUBLIC_BASE_URL` to it.
4. Add `<PUBLIC_BASE_URL>/callback` as an exact Spotify Redirect URI.
5. Redeploy.

Spotify development-mode apps may require users to be allowlisted.
