// Serve the existing GitHub Pages deployment so main remains the release source.
const origin = 'https://yeonseong-lee.github.io/magic-loading';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url, 308);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const path = url.pathname === '/index.html' ? '/' : url.pathname;
    if (path !== '/' && !/^\/(?:assets|dist)\/[\w.-]+$/.test(path)) {
      return new Response('Not found', { status: 404 });
    }
    return fetch(origin + path, { method: request.method });
  },
};
