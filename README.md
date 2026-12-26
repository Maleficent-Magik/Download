# yt-dlp Public Web Downloader

A minimal public frontend hosted on GitHub Pages, with a Cloudflare Worker acting as a protected gateway to GitHub Actions.

## Architecture

- **GitHub Pages** serves the static website.
- **Cloudflare Worker** verifies Cloudflare Turnstile, applies a basic per-IP rate limit using KV, validates YouTube URLs, and dispatches a workflow.
- **GitHub Actions** runs `yt-dlp` + FFmpeg and uploads the result as a short-lived workflow artifact.

The GitHub token is stored as a Worker secret. It is never sent to the browser.

> This starter intentionally accepts YouTube URLs only. Do not expose a public, unrestricted downloader without abuse controls. Use the service only for content you are authorized to download and in compliance with applicable terms and law.

## 1. Create the GitHub repository

Create a repository (for example `yt-dlp-web`) and push the contents of this folder to its `main` branch.

Enable **Settings → Pages → Deploy from a branch → main → / (root)**.

The site will be available at `https://YOUR-USER.github.io/YOUR-REPO/`.

## 2. Configure GitHub Actions

In the repository, open **Settings → Actions → General** and make sure Actions are enabled.

The workflow is in `.github/workflows/download.yml`. It accepts:
- a YouTube URL;
- `video` or `audio`;
- a maximum video quality (360, 480, 720, 1080).

The resulting file is uploaded as an artifact named `yt-dlp-download` for 1 day. Open the repository's **Actions** tab, open the relevant run, and download the artifact.

## 3. Create a GitHub token

Create a fine-grained personal access token restricted to this repository:
- Repository access: **Only select repositories** → your repository.
- Repository permissions: **Actions: Read and write**.
- No other permissions are required for dispatching this workflow.

Store it as a Cloudflare Worker secret named `GITHUB_TOKEN`. Never put it in `config.js`, HTML, or browser JavaScript.

## 4. Configure Cloudflare Turnstile

In the Cloudflare dashboard, create a Turnstile widget for your Pages domain.

You will need:
- the **site key** (public; used in `site/config.js`);
- the **secret key** (private; stored as Worker secret `TURNSTILE_SECRET`).

## 5. Deploy the Cloudflare Worker

Install Wrangler and authenticate with Cloudflare, then from the `worker/` folder:

```bash
npm install
npx wrangler kv namespace create RATE_LIMIT
```

Copy the returned namespace ID into `worker/wrangler.toml` under `[[kv_namespaces]]`.

Set the Worker secrets:

```bash
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put TURNSTILE_SECRET
```

Edit `worker/wrangler.toml`:
- `GITHUB_OWNER`: your GitHub username or organization;
- `GITHUB_REPO`: repository name;
- `SITE_ORIGIN`: exact GitHub Pages origin, e.g. `https://YOUR-USER.github.io`;
- `WORKFLOW_FILE`: `download.yml`;
- `GITHUB_REF`: `main`.

Deploy:

```bash
npx wrangler deploy
```

Copy the deployed Worker URL (for example `https://yt-dlp-gateway.YOUR-SUBDOMAIN.workers.dev`) into `site/config.js`.

## 6. Configure the website

Edit `site/config.js`:

```js
window.APP_CONFIG = {
  apiBaseUrl: "https://YOUR-WORKER.workers.dev",
  turnstileSiteKey: "YOUR_TURNSTILE_SITE_KEY"
};
```

For the simplest GitHub Pages setup, copy `site/index.html`, `site/styles.css`, `site/config.js`, and `site/app.js` into the repository root (next to `.github/` and `worker/`), then edit the root `config.js`. Alternatively, configure a Pages deployment workflow to publish the `site/` directory.

## 7. Test

1. Open the public Pages URL.
2. Paste a YouTube video URL.
3. Choose video or audio and complete Turnstile.
4. Submit. The Worker dispatches the GitHub Actions workflow.
5. Open **Actions** in the repository, wait for the run to finish, and download `yt-dlp-download`.

## Public deployment notes

- The Worker uses Turnstile and a KV counter (5 submissions per IP per hour by default).
- The Worker only accepts `youtube.com` and `youtu.be` hosts.
- GitHub Actions usage limits and artifact retention apply.
- Anyone can submit eligible URLs to a public endpoint. Monitor Worker and Actions usage, and disable the Worker if abuse occurs.
- For a larger public service, add stronger abuse controls, quotas, queueing, and a dedicated object-storage delivery flow.
