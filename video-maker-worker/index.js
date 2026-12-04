// Introvert Here video maker on Cloudflare (30 Nov 2026; replaces the GitHub Actions render).
// Only the approvals app can reach it (service binding; no public address). The app sends
// POST /render { spec } with the pictures already inlined, and gets the finished mp4 back.
import { Container, getContainer } from "@cloudflare/containers";

export class VideoMaker extends Container {
  defaultPort = 8080;
  sleepAfter = "3m";   // stays warm briefly after a render, then sleeps (no cost while asleep)
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path !== "/render" && path !== "/health") return new Response("not found", { status: 404 });
    const box = getContainer(env.VIDEO_MAKER, "main");
    return box.fetch(request);
  },
};
