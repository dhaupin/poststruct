// src/checks/i18n.mjs - the i18n module (PRD M2).
//
// File-on-disk checks over what a baked tree already carries. No network, no
// source archaeology: the same input shape as every other module (a page is a
// path plus its raw HTML).
//
//   i18n/lang-missing       <html> with no lang attribute, or an empty one (FAIL)
//   i18n/lang-conflict      a lang claim on <html> that disagrees with a
//                           content-language meta or an og:locale on the same
//                           page - different PRIMARY subtag, so en-US vs en-GB
//                           is not a conflict and en vs fr is (FAIL)
//   i18n/hreflang-orphan    a same-origin hreflang pointing at a page that was
//                           never built, so the language alternate 404s (FAIL)
//   i18n/hreflang-no-return a same-origin hreflang whose target is itself in
//                           the i18n graph but names no alternate back (WARN; a
//                           one-way hreflang is legal for a hub or an
//                           x-default, so it is noise as a FAIL)
//
// Scope guard: only same-origin hreflang targets are checked. A cross-origin
// hreflang is another site's promise, not this tree's, the same way an
// external <a href> is out of the links module.
import { readFileSync } from 'node:fs'
import { findTags, attr, relTokens } from '../core.mjs'
import { dirname, relative, sep } from 'node:path'
import { resolveIn } from './links.mjs'

const ENTITIES = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>' }
const decode = (s) => s.replace(/&(?:amp|quot|#39|apos|lt|gt);/g, (m) => ENTITIES[m] || m)

// A language tag's primary subtag: 'en-US' and 'en-GB' share 'en'. Region
// differences are not a conflict, language differences are.
const primary = (tag) => String(tag).trim().toLowerCase().split('-')[0]

const isAlternate = (tag) => relTokens(tag).includes('alternate')

function htmlLang(head) {
  const m = head.match(/<html\b[^>]*\blang\s*=\s*["']([^"']*)["']/i)
  return m ? decode(m[1]).trim() : null
}

// The path half of an href when the target is same-origin, else null. A
// root-relative or relative href is same-origin by definition; a
// protocol-relative or other-scheme href is not; an absolute http(s) href is
// same-origin only when its host matches the page's own (see `hostOf`).
function sameOriginPath(href, selfHost) {
  if (href.startsWith('//')) return null
  const abs = href.match(/^https?:\/\/([^/]+)(\/.*)?$/i)
  if (abs) return selfHost && abs[1].toLowerCase() === selfHost ? (abs[2] || '/') : null
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null
  return href
}

function hostOf(head) {
  const link = findTags(head, 'link').find((t) => relTokens(t).includes('canonical'))
  const href = link === undefined ? null : attr(link, 'href')
  const h = href && href.match(/^https?:\/\/([^/]+)/i)
  return h ? h[1].toLowerCase() : null
}

export function auditI18n(dist, pages, f, opts = {}) {
  const htmlAt = (abs) => readFileSync(abs, 'utf8')

  // The tree's host, used only for pages that declare no canonical of their
  // own. Read from the lexicographically first canonical host rather than the
  // first in walk order, so the fallback is a property of the tree's content
  // and not of the filesystem. A tree where pages disagree about their host is
  // a real misconfiguration - each page is judged against its own canonical
  // below, so the disagreement surfaces instead of being masked by whichever
  // page happened to be walked first.
  const hosts = pages
    .map((abs) => hostOf(htmlAt(abs).split('</head>')[0]))
    .filter(Boolean)
    .sort()
  const treeHost = hosts.length ? hosts[0] : null

  // Pass 1: read every page once, collect its lang and its hreflang edges.
  const pagesInfo = []
  for (const abs of pages) {
    const html = htmlAt(abs)
    const head = html.split('</head>')[0]
    const page = relative(dist, abs).split(sep).join('/')
    const baseDir = dirname(page) === '.' ? '' : dirname(page)
    const lang = htmlLang(head)
    const metaLang = head.match(/<meta\b[^>]*\bhttp-equiv\s*=\s*["']content-language["'][^>]*\bcontent\s*=\s*["']([^"']*)["']/i)
    const ogLocale = head.match(/<meta\b[^>]*\bproperty\s*=\s*["']og:locale["'][^>]*\bcontent\s*=\s*["']([^"']*)["']/i)
    // Each page is judged against its OWN canonical host, falling back to the
    // tree host only when it declares none. Judging a page's edges against
    // another page's host is how a broken hreflang used to go unreported.
    const selfHost = hostOf(head) || treeHost
    const edges = []
    for (const tag of findTags(html, 'link')) {
      if (!isAlternate(tag)) continue
      const tagLang = attr(tag, 'hreflang')
      const tagHref = attr(tag, 'href')
      if (tagLang === null || tagHref === null) continue
      const href = decode(tagHref).trim()
      if (!href) continue
      const path = sameOriginPath(href, selfHost)
      if (!path) continue
      const clean = path.split('#')[0].split('?')[0]
      if (!clean) continue
      edges.push({ tag: tagLang.trim(), path: clean, baseDir })
    }
    pagesInfo.push({ abs, page, baseDir, lang, metaLang: metaLang && metaLang[1], ogLocale: ogLocale && ogLocale[1], edges })
  }

  // Pass 2: per-page findings (lang presence, lang conflicts, orphan targets),
  // recording the resolved edges for the return-link pass.
  let hreflangSeen = 0
  const namesByPage = new Map(pagesInfo.map((p) => [p.page, new Set()]))
  for (const p of pagesInfo) {
    if (p.lang === null || p.lang === '') {
      f.fail(p.page, 'i18n/lang-missing', 'no <html lang> attribute (or it is empty)')
    } else {
      if (p.metaLang && primary(p.metaLang) && primary(p.metaLang) !== primary(p.lang)) {
        f.fail(p.page, 'i18n/lang-conflict', `<html lang="${p.lang}"> disagrees with content-language "${p.metaLang}"`)
      }
      // og:locale is underscore-separated ('en_US'); normalize to the tag form.
      if (p.ogLocale && primary(p.ogLocale.replace('_', '-')) && primary(p.ogLocale.replace('_', '-')) !== primary(p.lang)) {
        f.fail(p.page, 'i18n/lang-conflict', `<html lang="${p.lang}"> disagrees with og:locale "${p.ogLocale}"`)
      }
    }

    for (const e of p.edges) {
      hreflangSeen += 1
      const target = resolveIn(dist, e.baseDir, e.path)
      if (!target) {
        f.fail(p.page, 'i18n/hreflang-orphan', `hreflang "${e.tag}" points at ${e.path} which was not built`)
        continue
      }
      namesByPage.get(p.page).add(relative(dist, target).split(sep).join('/'))
    }
  }

  // Pass 3: the return-link half. For every edge A -> B where B itself carries
  // hreflangs, B must name A back. Only fires when B is in the i18n graph, so a
  // page that names A without declaring alternates of its own is not flagged.
  for (const p of pagesInfo) {
    for (const targetPage of namesByPage.get(p.page)) {
      const target = pagesInfo.find((x) => x.page === targetPage)
      if (!target || !target.edges.length) continue
      if (!namesByPage.get(targetPage).has(p.page)) {
        f.warn(p.page, 'i18n/hreflang-no-return', `hreflang to ${targetPage}, which names no alternate back`)
      }
    }
  }

  return { hreflangSeen, langPages: pagesInfo.filter((p) => p.lang).length }
}
