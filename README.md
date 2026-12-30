# CodeWithMe

**Live Site:** [https://badassaman4014.github.io/codewithme/](https://badassaman4014.github.io/codewithme/)

A **100% free, zero-backend, GitHub Pages-hostable** collaborative code editor for live coding sessions and classrooms (professors & students).

> Share a session link (`https://badassaman4014.github.io/codewithme/?room=<room-id>`) or project the built-in QR code so anyone can join and code together in real time.

## Features
- **Zero Cost / Zero Backend:** Hosted purely as static files on GitHub Pages. Real-time sync runs peer-to-peer over WebRTC using **Yjs** CRDTs + **Trystero** (serverless signaling via public Nostr, WebTorrent, or MQTT relays).
- **Live Collaborative Editor:** CodeMirror 6 with remote cursors, name badges, per-user Undo/Redo, multi-file tabs, syntax highlighting for 12+ languages, dark/light themes, and local `IndexedDB` persistence.
- **Classroom Mode (Professor & Students):**
  - Host secret link (`?room=...&host=...`) verified locally via Web Crypto SHA-256.
  - **Lecture Read-Only Lock:** Prevent accidental edits by students during live demos.
  - **Raise Hand & Grant Edit:** Students can raise their hand and the host can grant live edit access.
  - **Follow Host:** Students automatically follow the professor's active file and line.
  - **QR Code Sharing:** Project a room QR code so students join in seconds.
  - **Room Chat with Line Jumps:** Click `@L24` in chat to jump straight to line 24.
- **In-Browser Code Execution:** Run **JavaScript**, **HTML**, and **Python (Pyodide WebAssembly)** directly in the browser without any server.

## Local Development
```bash
npm install
npm run dev
```

> **Tip for testing P2P locally:** Open the same `?room=...` link in one **Normal window** and one **Incognito/Private window** so WebRTC registers two distinct peers.

## Deploy to GitHub Pages (Free)
1. Create a GitHub repository named `codewithme` (or update `vite.config.ts` / `GITHUB_REPOSITORY`).
2. Push this project to the `main` branch.
3. In your GitHub repo, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
4. The workflow in `.github/workflows/deploy.yml` builds and publishes your site automatically.
