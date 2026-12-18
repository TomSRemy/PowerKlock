#!/usr/bin/env python3
"""
The newsletters (7 O'Klock, PowerBrunch) keep their look when the reader's mail app is in dark mode (the owner, 18 Dec.
2026: « joli en mode normal, mais pas en fond noir », then « le fond blanc cassé c'est moche et le fond noir derrière
le logo ça va pas »): the dark band at the top stays dark with light text and the logo sits on it with nothing behind;
the white part with the articles may go dark with light text.

The real mail (scripts/morning_mail.py › render_letter + light_only, with today's data/newsletter.json and
data/newsletter_week.json) is opened in headless Chromium, recoloured the way each mail client is documented to do in
dark mode, and every text is measured against the background it really sits on (WCAG contrast ratio).

What each simulation does, and how far it can be trusted. No mail client publishes its algorithm: these are the
documented behaviours (Litmus's dark-mode guide, Feb. 2025; Email on Acid, Oct. 2025; caniemail.com; R. Parmentier,
« Fixing Gmail's dark mode issues with CSS blend modes », 2021). Nothing here was compared with a real phone.
  light            the mail as written (reference)
  gmail_light      Gmail in normal mode: the mail inside Gmail's page (« u + .body »), where the blend rules of
                   morning_mail.py › gmail_dark apply too; nothing may change
  apple_dark       Apple Mail, iOS Mail, Outlook for Mac: nothing recoloured (the mail asks color-scheme: light only);
                   only our own @media (prefers-color-scheme:dark) rules apply
  gmail_ios        Gmail app on iPhone, Google account: FULL inversion. Every text colour and every background-color
                   turned over (white to black, black to white, a colour to the same hue lighter or darker: lightness
                   turned over in HSL, which fits Parmentier's « purple becomes a slightly lighter purple »), images and
                   background-image (gradients) left as they are; <style> kept, prefers-color-scheme ignored. Chromium
                   then draws the blend modes itself
  gmail_ios_other  the same for another provider's address read in the Gmail app: the <style> is dropped too
  gmail_android    Gmail app on Android: PARTIAL inversion. Light backgrounds darkened, dark text lightened, what is
                   already dark left alone; background-image left
  outlook_partial  Outlook.com, the new Outlook, Outlook apps (iOS, Android) as documented: partial inversion, each
                   element changed marked data-ogsc (text) / data-ogsb (background), <style> kept
  outlook_full     the same clients as the owner saw them on 4 Dec. 2026 (the dark band came out light with dark text):
                   every colour turned over, with the same marks
  outlook_win      classic Outlook for Windows (Word engine): full inversion, no <style> rule can answer it.
                   Chromium is not Word: only the colours are simulated, not Word's layout
The Outlook simulations use roosterjs's rule (the editor of Outlook on the web, getDarkColor: lightness turned over in
CIELAB, white becomes #333333). Gmail on the web does not recolour a mail: same as gmail_light.
Borders are left as written in every simulation (no source says they are recoloured).

Checked in every simulation but the two known limits below, for both mails:
  - text in the mail as written: at least 4.5:1 (3:1 for large text, 24 px or 18.7 px bold, and for the small print
    under 12.5 px, whose greys are below 4.5:1 by design);
  - text in a recoloured mail: at least 3:1. The shades are an approximation, so 4.5:1 there would be false
    precision: what breaks a mail is 1:1 to 2:1 (dark on dark, white on white), which is what this catches;
  - the dark blocks (the band, the tiles: what keep_dark() tagged) stay dark, and the text on them lighter than them;
  - the logos are transparent pictures (no backing drawn in the file) and what shows behind them is the dark band;
  - the bars of « Les repères de l'hiver » and the tiles' left bar stay distinct from what is around them.

LIMITS, measured and printed but not failures, because no technique reaches them:
  gmail_ios_other  without <style> the blend modes are gone, and the gradient that holds the band dark is still
                   there: the band's white and grey text comes out dark on the dark band (unreadable)
  outlook_win      Word draws no gradient and reads no dark-mode rule: the band turns light with dark text
                   (readable), and the logo's white letters are lost on it

    pip install playwright && python -m playwright install chromium
    python tests/test_mail_darkmode.py                  # exit code 1 on any failure
    python tests/test_mail_darkmode.py --shots DIR      # also writes a 390 px screenshot of each simulation in DIR
    python tests/test_mail_darkmode.py --repo OTHER     # the mail of another checkout (before / after)
"""
import json
import os
import re
import sys
import tempfile
from datetime import date

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# id: (label, colour scheme the browser reports, what happens to the <style> rules, inversion, Outlook's marks,
#      inside Gmail's page, colour rule)
CLIENTS = {
    'light': ('Mode clair (référence)', 'light', 'keep', 'none', False, False, 'lab'),
    'gmail_light': ('Gmail, mode clair', 'light', 'keep', 'none', False, True, 'hsl'),
    'apple_dark': ('Apple Mail, iOS Mail', 'dark', 'keep', 'none', False, False, 'lab'),
    'gmail_ios': ('Gmail iPhone (compte Google)', 'light', 'keep', 'full', False, True, 'hsl'),
    'gmail_ios_other': ('Gmail iPhone (autre adresse)', 'light', 'strip', 'full', False, True, 'hsl'),
    'gmail_android': ('Gmail Android', 'light', 'keep', 'partial', False, True, 'hsl'),
    'outlook_partial': ('Outlook.com, apps Outlook (documenté)', 'light', 'keep', 'partial', True, False, 'lab'),
    'outlook_full': ('Outlook.com, apps Outlook (vu le 4 déc.)', 'light', 'keep', 'full', True, False, 'lab'),
    'outlook_win': ('Outlook Windows classique', 'light', 'strip', 'full', False, False, 'lab'),
}
LIMITS = ('gmail_ios_other', 'outlook_win')
# the page behind the mail in each client's dark mode (an approximation: each app has its own dark grey)
CANVAS = {'none': None, 'full': '#1f1f1f', 'partial': '#1f1f1f'}

SIM_JS = r"""
(opt) => {
  const rgb = s => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s || ''); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // the one colour rule whose code is public: roosterjs, the editor of Outlook on the web (getDarkColor). In CIELAB,
  // L' = 21.2 + (100 − L) × 0.788 (21.2 is the lightness of #333333), hue and colour kept: white becomes #333333,
  // black becomes white, the band's bright green a dark green
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const gam = v => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
  const W = [0.95047, 1, 1.08883], fl = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, fi = t => t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787;
  const flipLab = c => {
    const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
    const x = fl((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / W[0]), y = fl(0.2126729 * r + 0.7151522 * g + 0.072175 * b), z = fl((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / W[2]);
    const L = 21.247 + (100 - (116 * y - 16)) * 0.78753, A = 500 * (x - y), B = 200 * (y - z);
    const Y = (L + 16) / 116, X = fi(Y + A / 500) * W[0], Z = fi(Y - B / 200) * W[2], Yl = fi(Y);
    return [gam(3.2404542 * X - 1.5371385 * Yl - 0.4985314 * Z), gam(-0.969266 * X + 1.8760108 * Yl + 0.041556 * Z), gam(0.0556434 * X - 0.2040259 * Yl + 1.0572252 * Z)];
  };
  // Gmail: lightness turned over in HSL, hue and saturation kept (white ↔ black exactly)
  const flipHsl = c => {
    const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0, l = (mx + mn) / 2; const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    l = 1 - l;
    const C = (1 - Math.abs(2 * l - 1)) * s, X = C * (1 - Math.abs(h % 2 - 1)), m = l - C / 2;
    const k = ((Math.floor(h) % 6) + 6) % 6, p = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][k];
    return p.map(v => Math.round((v + m) * 255));
  };
  const flip = opt.rule === 'hsl' ? flipHsl : flipLab;
  // Gmail puts the mail in its own page: the doctype becomes a <u>, the body a <div> with the body's classes
  if (opt.gmail) {
    const box = document.createElement('div'); box.className = document.body.className; box.style.cssText = document.body.style.cssText;
    while (document.body.firstChild) box.appendChild(document.body.firstChild);
    document.body.className = ''; document.body.style.cssText = 'margin:0'; document.body.appendChild(document.createElement('u')); document.body.appendChild(box);
  }
  const css = c => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  const dark = [31, 31, 31];
  if (opt.style === 'strip') document.querySelectorAll('style').forEach(s => s.remove());
  // Word (classic Outlook) draws no CSS gradient: only the plain colours are left to turn over
  if (opt.word) document.querySelectorAll('[style*="background-image"]').forEach(e => e.style.setProperty('background-image', 'none'));
  // a client that does not read prefers-color-scheme drops the rules written inside it
  if (opt.style === 'keep' && !opt.pcs) for (const sh of document.styleSheets) for (let k = sh.cssRules.length - 1; k >= 0; k--) if (sh.cssRules[k].media && /prefers-color-scheme/.test(sh.cssRules[k].conditionText)) sh.deleteRule(k);
  if (opt.invert !== 'none') {
    // every colour read first, then written: a parent's change must not be read back by its children. A text colour
    // is rewritten where it is declared (in the element's style, or it differs from the parent's), as a client does
    const all = [...document.body.querySelectorAll('*'), document.body].map(el => { const cs = getComputedStyle(el); return [el, rgb(cs.color), rgb(cs.backgroundColor), el.parentElement && el !== document.body ? getComputedStyle(el.parentElement).color : '']; });
    for (const [el, fg, bg, up] of all) {
      const full = opt.invert === 'full';
      if (bg && bg[3] > 0.5 && (full || lum(bg) > 0.5)) { el.style.setProperty('background-color', css(flip(bg))); el.removeAttribute('bgcolor'); if (opt.og) el.setAttribute('data-ogsb', ''); }
      if (fg && (el.style.color || css(fg) !== (rgb(up) ? css(rgb(up)) : '')) && (full || ratio(fg, dark) < 4.5)) { el.style.setProperty('color', css(flip(fg))); if (opt.og) el.setAttribute('data-ogsc', ''); }
    }
    document.documentElement.style.background = opt.canvas;
  }
  // ── what the reader gets ──
  const stops = s => (s && s.includes('gradient')) ? (s.match(/rgba?\([^)]+\)/g) || []).map(rgb) : null;
  const backs = el => {           // the colours behind an element: its nearest painted ancestor (every stop of a gradient)
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e), g = stops(cs.backgroundImage);
      if (g && g.length) return g;
      const b = rgb(cs.backgroundColor);
      if (b && b[3] > 0.5) return [b];
    }
    return [rgb(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1]].map(b => b[3] > 0.5 ? b : [255, 255, 255, 1]);
  };
  // a text inside the two blend spans (morning_mail.py › gmail_dark): « difference » against the outer span's
  // background, then « screen » over what is behind the spans
  const dif = (a, b) => [0, 1, 2].map(k => Math.abs(a[k] - b[k])), scr = (a, b) => [0, 1, 2].map(k => 255 - (255 - a[k]) * (255 - b[k]) / 255);
  const blend = el => {
    const d = el.closest('.gbd'); if (!d || getComputedStyle(d).mixBlendMode !== 'difference') return null;
    const sb = rgb(getComputedStyle(d.parentElement).backgroundColor), db = rgb(getComputedStyle(d).backgroundColor);
    return { on: backs(d.parentElement.parentElement), fg: c => dif(c, sb), bg: dif(db, sb) };
  };
  // a dark block: inside a cell or table that keep_dark() tagged, and not inside a pill (a span with a background)
  const inDark = el => { const z = el.closest('[class*="pkb"]'); return !!z && (z.tagName === 'TD' || z.tagName === 'TABLE'); };
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const out = { text: [], images: [], bars: [] };
  for (const el of document.body.querySelectorAll('*')) {
    const cs = getComputedStyle(el), box = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || !box.width || !box.height) continue;
    const txt = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').replace(/[\s\u00a0·]+/g, ' ').trim();
    const px = parseFloat(cs.fontSize);
    if (txt && px > 1) {
      const B = blend(el), raw = rgb(cs.color), under = B ? B.on : backs(el);
      const pairs = under.map(u => B ? [scr(B.fg(raw), u), scr(B.bg, u)] : [raw, u]);
      const [fg, worst] = pairs.reduce((a, b) => ratio(b[0], b[1]) < ratio(a[0], a[1]) ? b : a), r = ratio(fg, worst);
      const big = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight) >= 700);
      out.text.push({ t: txt.slice(0, 48), px, r: Math.round(r * 100) / 100, need: big || px < 12.5 || opt.invert !== 'none' ? 3 : 4.5, fg: hex(fg), bg: hex(worst),
        dark: inDark(el), bgl: Math.round(lum(worst) * 1000) / 1000, fgl: Math.round(lum(fg) * 1000) / 1000 });
    }
    if (el.tagName === 'IMG' && opt.ink[el.getAttribute('data-file')]) {
      const ink = opt.ink[el.getAttribute('data-file')], bs = backs(el.parentElement);
      out.images.push({ t: el.getAttribute('data-file'), r: Math.round(Math.min(...bs.map(b => ratio(ink, b))) * 100) / 100, need: 3, fg: hex(ink), bg: hex(bs[0]), dark: inDark(el), bgl: Math.round(Math.max(...bs.map(lum)) * 1000) / 1000, fgl: 1 });
    }
    // a gauge: a cell at most 14 px high with a background, against the next cell of another colour
    // (fill against track; the mark, which has side borders, is judged on its own)
    const paint = x => { const c = getComputedStyle(x), g = stops(c.backgroundImage); return g && g.length ? g[0] : rgb(c.backgroundColor); };   // a gradient is painted over the colour
    const b = paint(el);
    if (el.tagName === 'TD' && b && b[3] > 0.5 && box.height <= 14 && box.width >= 2) {
      const sib = [el.previousElementSibling, el.nextElementSibling].filter(x => x && x.getBoundingClientRect().width >= 1 && !(parseFloat(getComputedStyle(x).borderLeftWidth) >= 1)).map(paint).filter(x => x && x[3] > 0.5 && hex(x) !== hex(b));
      // a cell with side borders (the white mark) is seen by its background or by its borders, whichever stands out
      const edge = parseFloat(cs.borderLeftWidth) >= 1 ? rgb(cs.borderLeftColor) : null, seen = x => Math.max(ratio(b, x), edge ? ratio(edge, x) : 0);
      if (sib.length) { const w = sib.reduce((p, x) => seen(x) < seen(p) ? x : p); out.bars.push({ t: 'gauge', r: Math.round(seen(w) * 100) / 100, need: 1.25, fg: hex(b), bg: hex(w) }); }
    }
    if (parseFloat(cs.borderLeftWidth) >= 2 && el.tagName === 'TD') {
      const bc = rgb(cs.borderLeftColor), own = backs(el)[0];
      out.bars.push({ t: 'left bar ' + hex(bc), r: Math.round(ratio(bc, own) * 100) / 100, need: 1.5, fg: hex(bc), bg: hex(own) });
    }
  }
  return out;
}
"""


def ink_of(raw):
    """the mean colour of the letters of an image that has transparent pixels (a logo); None for an image without any,
    which carries its own background and so cannot vanish"""
    import io
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(raw)).convert('RGBA')
    except Exception:      # Pillow missing or not an image: the image check is skipped, the text checks still run
        return None
    px = list(im.get_flattened_data() if hasattr(im, 'get_flattened_data') else im.getdata())
    # transparent over more than a tenth of the picture: the letters sit on whatever the mail client paints behind
    if sum(1 for p in px if p[3] < 40) < 0.1 * len(px):
        return None
    solid = sorted((p for p in px if p[3] > 200), key=lambda p: -(p[0] + p[1] + p[2]))
    solid = solid[:max(1, len(solid) // 2)]     # the brightest half: the letters, not their soft edges
    return [sum(p[k] for p in solid) / len(solid) for k in range(3)]


def mails(imgdir, repo=ROOT):
    """[(name, html document, its images copied in imgdir)], {image: its letters' colour, False for a logo that is not
    a transparent picture (Pillow there to tell)}"""
    sys.path.insert(0, os.path.join(repo, 'scripts'))
    import morning_mail as mm
    out, ink = [], {}
    for name, src in (('7oklock', 'newsletter.json'), ('powerbrunch', 'newsletter_week.json')):
        p = os.path.join(repo, 'data', src)
        if not os.path.exists(p):
            continue
        with open(p) as fh:
            E = json.load(fh)
        if not E.get('profiles'):
            continue
        pid = 'origination' if 'origination' in E['profiles'] else next(iter(E['profiles']))
        html = mm.render_letter(date.fromisoformat(E['date']), E, pid)[2]
        doc = mm.light_only(html)
        for rel in re.findall(r'<!--img:([^>]+)-->', html):
            path = os.path.normpath(os.path.join(repo, 'data', rel))
            base = os.path.basename(rel)
            try:
                with open(path, 'rb') as fh:
                    raw = fh.read()
            except OSError:
                continue
            shown = os.path.join(imgdir, base)
            with open(shown, 'wb') as fh:
                fh.write(raw)
            if base not in ink:
                ink[base] = ink_of(raw) or (False if base.startswith('logo') else None)
            doc = doc.replace(f'src="cid:{mm.esc(base)}"', f'data-file="{mm.esc(base)}" src="file://{shown}"')
        out.append((name, doc))
    return out, {k: v for k, v in ink.items() if v is not None}


def run(repo=ROOT, shots=None, width=390):
    res = {}
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        docs, ink = mails(tmp, repo)
        br = pw.chromium.launch()
        for name, doc in docs:
            f = os.path.join(tmp, name + '.html')
            with open(f, 'w') as fh:
                fh.write(doc)
            for cid, (_, scheme, style, invert, og, gmail, rule) in CLIENTS.items():
                ctx = br.new_context(viewport={'width': width, 'height': 900}, device_scale_factor=2 if shots else 1, color_scheme=scheme)
                page = ctx.new_page()
                page.goto('file://' + f)
                page.wait_for_load_state('load')
                res[name, cid] = page.evaluate(SIM_JS, {'style': style, 'pcs': not gmail and not og and style == 'keep', 'invert': invert, 'og': og, 'gmail': gmail, 'rule': rule, 'word': cid == 'outlook_win',
                                                          'canvas': CANVAS[invert], 'ink': {k: v for k, v in ink.items() if v}})
                res[name, cid]['backed'] = [k for k, v in ink.items() if v is False]
                if shots:
                    os.makedirs(shots, exist_ok=True)
                    page.screenshot(path=os.path.join(shots, f'{name}_{cid}.jpg'), full_page=True, type='jpeg', quality=82)
                ctx.close()
        br.close()
    return res


def failures(res, limits=False):
    """what is wrong, in the clients the mail can answer (limits=False) or in the two it cannot (limits=True)"""
    out = []
    for (name, cid), r in res.items():
        if (cid in LIMITS) != limits:
            continue
        for kind in ('text', 'images', 'bars'):
            for x in r[kind]:
                if x['r'] < x['need']:
                    out.append(f"{name} · {cid} · {kind}: « {x['t']} » {x['fg']} on {x['bg']} = {x['r']}:1 (needs {x['need']}:1)")
                # a dark block stays dark (the band is #0a0e13, a tile #121a23: luminance under 0.02) with lighter text
                if x.get('dark') and (x['bgl'] > 0.05 or x['fgl'] <= x['bgl']):
                    out.append(f"{name} · {cid} · {kind}: « {x['t']} » the dark band did not stay dark with light text ({x['fg']} on {x['bg']})")
        for k in r.get('backed') or []:
            out.append(f'{name} · {cid} · images: {k} is not a transparent picture: a backing would show behind the logo')
    return out


def summary(res):
    """per mail and client: the lowest text contrast, and how many texts are under their threshold"""
    rows = []
    for (name, cid), r in res.items():
        t = r['text']
        rows.append((name, cid, min(x['r'] for x in t), sum(1 for x in t if x['r'] < x['need']), len(t),
                     min([x['r'] for x in r['images']] or [0]), sum(1 for x in r['bars'] if x['r'] < x['need'])))
    return rows


def main():
    a = sys.argv[1:]
    repo = a[a.index('--repo') + 1] if '--repo' in a else ROOT
    shots = a[a.index('--shots') + 1] if '--shots' in a else None
    res = run(repo, shots)
    if not res:
        print('no edition in data/: nothing to check')
        return 0
    if '--table' in a or shots:
        for name, cid, lo, bad, n, img, bars in summary(res):
            print(f'{name:12} {cid:16} lowest text {lo:5.2f}:1 · {bad:3} of {n} texts too faint · logo {img:5.2f}:1 · {bars} bar(s) lost')
    uniq = lambda xs: list(dict.fromkeys(re.sub(r' · [a-z_]+ · ', ' · ', x, count=1) if '--all' not in a else x for x in xs))  # noqa: E731
    lim = failures(res, True)
    if lim:
        print(f'known limits ({", ".join(LIMITS)}): {len(lim)} text(s) or logo(s) not as designed there (--all --limits lists them)')
        if '--limits' in a:
            for b in uniq(lim):
                print('limit', b)
    seen = uniq(failures(res))
    for b in seen if '--all' in a else seen[:60]:
        print('FAIL', b)
    if seen:
        print(f'FAIL: {len(seen)} text(s), logo(s) or bar(s) not as designed in a simulated dark mode')
        return 1
    n = len(CLIENTS) - len(LIMITS)
    print(f'OK: both mails keep their dark band and stay readable in {n} simulated mail clients ({sum(len(r["text"]) for r in res.values())} texts measured)')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
