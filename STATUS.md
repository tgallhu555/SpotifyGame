# Project Status - Paused

This public, multi-user Spotify game is paused. It was dropped as too complex
for the intended audience; no further deployment work is planned unless that
decision is reversed.

## Repositories

- SpotifyMatrix: https://github.com/tgallhu555/SpotifyMatrix
- SpotifyGame: https://github.com/tgallhu555/SpotifyGame

Local folders:

- `E:\Data\Spotify` — SpotifyMatrix
- `E:\Data\SpotifyGame` — SpotifyGame

## Intended direction before pause

The intended SpotifyGame deployment was a public Railway web app supporting
multiple users. Each user would authorize Spotify separately, and personal
mode would use that user's Spotify data. Global mode would use application
credentials.

The intended implementation used:

- Railway-hosted Python web server
- PostgreSQL for per-user session/token storage
- Spotify OAuth
- Separate normal Spotify accounts for users
- A Spotify Developer app for the Client ID and Client Secret

## Current known state

- Local separation of SpotifyMatrix and SpotifyGame was completed.
- Both repositories were pushed to GitHub.
- A Railway project was created from SpotifyGame.
- PostgreSQL was added.
- A Railway public domain was generated:
  `web-production-4b4e299c.up.railway.app`
- Spotify Developer Client ID and Secret were described as wired to Railway,
  but credential values must not be stored in this repository or status file.
- The project should not be considered production-ready or fully deployed
  without checking the latest Railway deployment/runtime logs.

## Why it was paused

The setup was judged too complex for lay users, including GitHub/Railway
configuration, Spotify Developer setup, OAuth redirects, environment
variables, database references, and Spotify app-mode allowlisting.

## Resumption checklist

Only needed if the project is reopened:

1. Decide whether an app actually needs public multi-user personal data.
2. Confirm the Railway web service has a valid `DATABASE_URL` reference.
3. Confirm the web service has `SPOTIFY_CLIENT_ID`,
   `SPOTIFY_CLIENT_SECRET`, and
   `PUBLIC_BASE_URL=https://web-production-4b4e299c.up.railway.app`.
4. Confirm the Spotify redirect URI exactly matches:
   `https://web-production-4b4e299c.up.railway.app/callback`.
5. Redeploy and inspect Railway logs.
6. Test global mode, login, and personal mode.

Do not commit `.env`, Spotify setup files, access tokens, refresh tokens, or
Spotify Client Secrets.
