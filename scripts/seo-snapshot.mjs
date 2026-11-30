// SEO snapshot of one prerendered HTML document, shared by scripts/perf-report.mjs and
// tests/preservation-seo.test.ts so both always compare the same fields.
// Preload links are deliberately not part of `links`: later groups may add font and image
// preloads, which are not SEO output.
export function seoSnapshot(html) {
  const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? html;
  return {
    title: /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? null,
    meta: [...head.matchAll(/<meta\s[^>]*>/gi)].map(([tag]) => tag).filter(tag => /\s(name|property)=/.test(tag)).sort(),
    links: [...head.matchAll(/<link\s[^>]*>/gi)].map(([tag]) => tag).filter(tag => /rel="(canonical|alternate|manifest|icon|apple-touch-icon)"/.test(tag)).sort(),
    jsonLd: [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map(([, body]) => body),
  };
}

export const SEO_FILES = ["sitemap.xml", "robots.txt", "manifest.webmanifest"];
