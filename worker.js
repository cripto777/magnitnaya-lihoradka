// Cloudflare Worker entry: the game is fully client-side, so the Worker only
// serves the static build output uploaded from ./public.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
