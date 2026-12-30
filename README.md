# Banter

A daily five-round game for practicing witty, kind comebacks. Gemini generates
fresh prompts and judges answers; the bundled backup collection is used when
prompt generation is unavailable.

**Play it live: https://banter-12d3.onrender.com/**

The free host sleeps when nobody is playing, so the first load can take about a
minute.

## Tech stack

- **Frontend:** HTML, CSS and vanilla JavaScript, with no framework or build step
- **Backend:** Node.js using its built-in HTTP server, with no npm dependencies
- **AI:** Google Gemini API (`gemini-3.5-flash-lite`) writes prompts and judges answers
- **Storage:** the browser's `localStorage` keeps scores and streaks, so there are no accounts or database
- **Fonts:** Fascinate and Nunito from Google Fonts
- **Hosting:** Render (free web service)

## Run locally with Gemini

Requires Node.js 20.6 or newer.

1. Create a `.env` file containing `GEMINI_API_KEY=your-key`.
2. From the project directory, run:

   ```sh
   node --env-file=.env server.js
   ```

3. Open http://127.0.0.1:8000.

## Host on Render

Create a web service from this repository with:

- Build command: `npm install`
- Start command: `node server.js`
- Environment variable: `GEMINI_API_KEY`

Each visitor can make 30 AI requests an hour (`RATE_LIMIT_REQUESTS` in `server.js`).

