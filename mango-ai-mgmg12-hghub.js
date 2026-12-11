// Mango AI / 芒果短剧 source for HGhub (HPP 1.0)
// Initial adapter; site markup and playback extraction may change.
export const meta = {
  id: "mangoai.mgmg12", name: "Mango AI · 芒果短剧", version: "0.1.9", protocol: 1,
  kind: "source", mature: true,
  linkDomains: ["mgmg12.com", "www.mgmg12.com", "mgmg25.com"],
  defaultHeaders: { Referer: "https://mgmg12.com/", "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36" }
};
const BASE = "https://mgmg12.com";
const CATEGORIES = [
  { id: "exclusive", label: "独家爽剧", url: "/category/du-jia-shuang-ju/" },
  { id: "ai-comic", label: "AI漫剧", url: "/category/ai-comic-drama/" },
  { id: "real", label: "真人短剧", url: "/category/adult-short-drama/" },
  { id: "masturbation-zone", label: "自慰专区", url: "/category/masturbation-zone/" },
  { id: "anime", label: "二次元", url: "/category/er-ci-yuan/" }
];
function absolute(href) { try { return new URL(href, BASE).toString(); } catch (_) { return ""; } }
function txt(node) { return node ? node.text().replace(/\s+/g, " ").trim() : ""; }
function idFromUrl(url) { const s = String(url); const m = s.match(/\/(?:series|watch)\/details\/([^/?#]+)/i); return m ? m[1].replace(/\.html$/i, "") : ""; }
function pageUrl(url, page) { const u = new URL(url); u.pathname = u.pathname.replace(/\/page\/\d+\/?$/i, "/").replace(/\/?$/, "/"); u.searchParams.delete("paged"); if (page > 1) u.pathname += "page/" + page + "/"; return u.toString(); }
async function getHtml(hg, url, ctx) {
  const r = await hg.http.fetch({ url, responseType: "text", timeoutMs: 20000, maxBytes: 5 * 1024 * 1024, headers: { Referer: BASE + "/" }, signal: ctx && ctx.signal });
  if (!r.ok) throw new hg.PluginError("UPSTREAM_ERROR", "Mango AI 暂时无法访问（HTTP " + r.status + "）");
  return r.data;
}
function parseCards(hg, html) {
  const doc = hg.html.parse(html), seen = new Set(), items = [];
  for (const a of doc.select('a[href*="/series/details/"], a[href*="/watch/details/"]')) {
    const href = absolute(a.attr("href")), id = idFromUrl(href);
    if (!id || seen.has(id)) continue;
    const box = a.parent() || a, img = a.first("img") || box.first("img");
    const cover = img ? (img.attr("data-src") || img.attr("data-original") || img.attr("data-lazy-src") || img.attr("src") || "") : "";
    const title = txt(a) || (img && (img.attr("alt") || img.attr("title"))) ||
      a.attr("title") || a.attr("aria-label") || a.attr("data-title") ||
      box.attr("title") || box.attr("data-title") || txt(box);
    const cleanTitle = String(title || "").replace(/\s+/g, " ").trim();
    if (!cleanTitle && !cover) continue;
    seen.add(id);
    const desc = txt(box);
    items.push({
      id, title: (cleanTitle || ("Drama " + id)).slice(0, 180), type: "short",
      ...(cover ? { cover: absolute(cover) } : {}),
      ...(desc && desc !== cleanTitle ? { description: desc.slice(0, 600) } : {})
    });
  }
  return items;
}
function episodesFrom(doc, currentUrl) {
  const out = [], seen = new Set();
  for (const a of doc.select('a[href*="ep="]')) {
    const href = absolute(a.attr("href")), label = txt(a), m = href.match(/[?&]ep=(\d+)/);
    const n = m ? Number(m[1]) : Number((label.match(/\d+/) || [])[0]);
    if (!href || !idFromUrl(href) || !Number.isFinite(n) || n < 1 || seen.has(n)) continue;
    seen.add(n);
    const parent = a.parent(), grand = parent && parent.parent();
    const statusText = [label, txt(parent), txt(grand), a.attr("aria-label") || "", a.attr("title") || ""].join(" ");
    const locked = /会员|VIP|解锁|金币|付费|购买/.test(statusText);
    const lockReason = /金币|付费|购买/.test(statusText) ? "该集需要站点金币或付费权限" : "需要站点会员权限";
    out.push({ id: href, index: n, label: String(n), ...(locked ? { locked: true, lockReason } : {}) });
  }
  if (!out.length) {
    const m = doc.text().match(/(\d+)\s*集全/), total = m ? Math.min(Number(m[1]), 300) : 1, base = currentUrl.split("?")[0];
    for (let n = 1; n <= total; n++) out.push({ id: base + "?ep=" + n, index: n, label: String(n) });
  }
  return out.sort((a,b) => a.index - b.index);
}
export default function (hg) {
  return {
    home: { async getSections(params, ctx) {
      const items = parseCards(hg, await getHtml(hg, BASE + "/", ctx));
      return { items: [{ id: "latest", title: "芒果短剧 · 最新", layout: "grid", items: items.slice(0, 30) }], next: null };
    } },
    catalog: {
      async getCategories() { return [{ id: "all", label: "全部短剧" }, ...CATEGORIES.map(c => ({ id: c.id, label: c.label }))]; },
      async list(params, ctx) {
        const cat = CATEGORIES.find(c => c.id === params.categoryId), url = cat ? BASE + cat.url : BASE + "/";
        const cursor = params.cursor == null || params.cursor === "" ? "1" : String(params.cursor);
        const page = Math.max(1, Number(cursor) || 1);
        const items = parseCards(hg, await getHtml(hg, pageUrl(url, page), ctx));
        return { items, next: items.length ? String(page + 1) : null };
      }
    },
    search: { async search(params, ctx) {
      const q = String(params.query || "").trim(); if (!q) return { items: [], next: null };
      const u = new URL(BASE + "/"); u.searchParams.set("s", q);
      return { items: parseCards(hg, await getHtml(hg, u.toString(), ctx)), next: null };
    } },
    media: {
      async getDetail(params, ctx) {
        const url = /^https?:\/\//.test(params.id) ? params.id : BASE + "/series/details/" + encodeURIComponent(params.id) + ".html?ep=1";
        const html = await getHtml(hg, url, ctx), doc = hg.html.parse(html);
        const title = txt(doc.first("h1")) || txt(doc.first("title")) || "Mango AI 短剧";
        const poster = doc.first('meta[property="og:image"]')?.attr("content") || doc.first("article img")?.attr("src") || "";
        const description = doc.first('meta[name="description"]')?.attr("content") || "";
        const episodes = episodesFrom(doc, url), tags = doc.select('a[rel="tag"]').map(n => txt(n)).filter(Boolean).slice(0, 20);
        return { id: idFromUrl(url) || String(params.id), title, type: "short", ...(poster ? { cover: absolute(poster) } : {}), ...(description ? { description } : {}), ...(tags.length ? { tags } : {}), episodeCount: episodes.length, totalEpisodes: episodes.length, playlists: [{ id: "main", label: "正片", kind: "main", episodes }] };
      },
      async resolvePlayback(params, ctx) {
        const episodeUrl = /^https?:\/\//.test(params.episodeId) ? params.episodeId : BASE + "/series/details/" + encodeURIComponent(params.mediaId) + ".html?ep=1";
        const html = await getHtml(hg, episodeUrl, ctx), doc = hg.html.parse(html), candidates = [];
        for (const n of doc.select("video[src], video source[src], source[src], iframe[src]")) { const src = n.attr("src"); if (src) candidates.push(absolute(src)); }
        const re = /https?:\/\/[^"'\\s<>]+?\.(?:m3u8|mp4)(?:\?[^"'\\s<>]*)?/ig; let m;
        while ((m = re.exec(html))) candidates.push(m[0].replace(/\\\//g, "/"));
        const stream = candidates.find(src => /\.(?:m3u8|mp4)(?:[?#]|$)/i.test(src));
        if (!stream) {
          if (/会员|VIP|金币解锁|积分解锁/.test(doc.text())) throw new hg.PluginError("CONTENT_LOCKED", "该集需要会员或解锁权限，请按站点提示登录/解锁。");
          throw new hg.PluginError("UPSTREAM_CHANGED", "页面未提供可识别的视频地址；播放器可能已调整或需要登录。");
        }
        return { streams: [{ url: stream, format: /\.m3u8(?:[?#]|$)/i.test(stream) ? "hls" : "progressive", label: "自动", headers: { Referer: BASE + "/" } }] };
      },
      matchUrl({ url }) { const mediaId = idFromUrl(url); if (!mediaId) return null; return { mediaId, episodeId: url }; }
    }
  };
}
