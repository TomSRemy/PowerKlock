#!/usr/bin/env python3
"""
The newsletters (7 O'Klock, PowerBrunch) stay readable when the reader's mail app is in dark mode (the owner, 18 Dec.
2026: « joli en mode normal, mais pas en fond noir »).

The real mail (scripts/morning_mail.py › render_letter + light_only, with today's data/newsletter.json and
data/newsletter_week.json) is opened in headless Chromium, recoloured the way each mail client is documented to do in
dark mode, and every text is measured against the background it really sits on (WCAG contrast ratio).

What each simulation does, and how far it can be trusted. No mail client publishes its algorithm: these are the
documented behaviours (Litmus's dark-mode guide, Feb. 2025; Email on Acid, Oct. 2025; caniemail.com; R. Parmentier,
« Fixing Gmail's dark mode issues with CSS blend modes », 2021), applied with the one colour rule whose code is public
(roosterjs, the editor of Outlook on the web: lightness turned over in CIELAB, hue kept). Gmail's own rule is not
published: its exact shades differ, and nothing here was compared pixel for pixel with a real phone.
  light            the mail as written (reference)
  apple_dark       Apple Mail, iOS Mail, Outlook for Mac: nothing recoloured (the mail asks color-scheme: light only);
                   only our own @media (prefers-color-scheme:dark) rules apply
  gmail_ios        Gmail app on iPhone, Google account: FULL inversion. Every text colour and every background-color
                   turned over, images and background-image (gradients) left as they are; <style> kept but
                   prefers-color-scheme ignored
  gmail_ios_other  the same for another provider's address read in the Gmail app: the <style> is dropped too
  gmail_android    Gmail app on Android: PARTIAL inversion. Light backgrounds darkened, dark text lightened, what is
                   already dark left alone; background-image left
  outlook_partial  Outlook.com, the new Outlook, Outlook apps (iOS, Android) as documented: partial inversion, each
                   element changed marked data-ogsc (text) / data-ogsb (background), <style> kept
  outlook_full     the same clients as the owner saw them on 4 Dec. 2026 (the dark band came out light with dark text):
                   every colour turned over, with the same marks
  outlook_win      classic Outlook for Windows (Word engine): full inversion, no <style> rule can answer it.
                   Chromium is not Word: only the colours are simulated, not Word's layout
Gmail on the web does not recolour a mail (its dark theme stops at the interface): same as « light », not simulated.
Borders are left as written in every simulation (no source says they are recoloured).

Checked in every simulation, for both mails:
  - text in the mail as written: at least 4.5:1 (3:1 for large text, 24 px or 18.7 px bold, and for the small print
    under 12.5 px, whose greys are below 4.5:1 by design);
  - text in a recoloured mail: at least 3:1. The shades are an approximation and the clients compress every contrast
    (white becomes #333333, not black), so 4.5:1 there would be false precision: what breaks a mail is 1:1 to 2:1
    (dark on dark, white on white), which is what this catches;
  - an image with transparent pixels (the logos: white and yellow letters) keeps 3:1 between its ink and what shows
    through: it carries its own backing, or its background stays dark;
  - the thick bars of « Les repères de l'hiver » and the tiles' left bar stay distinct from what is around them.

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

# id: (label, colour scheme the browser reports, what happens to the <style> rules, inversion, Outlook's marks)
CLIENTS = {
    'light': ('Mode clair (référence)', 'light', 'keep', 'none', False),
    'apple_dark': ('Apple Mail, iOS Mail', 'dark', 'keep', 'none', False),
    'gmail_ios': ('Gmail iPhone (compte Google)', 'light', 'keep', 'full', False),
    'gmail_ios_other': ('Gmail iPhone (autre adresse)', 'light', 'strip', 'full', False),
    'gmail_android': ('Gmail Android', 'light', 'keep', 'partial', False),
    'outlook_partial': ('Outlook.com, apps Outlook (documenté)', 'light', 'keep', 'partial', True),
    'outlook_full': ('Outlook.com, apps Outlook (vu le 4 déc.)', 'light', 'keep', 'full', True),
    'outlook_win': ('Outlook Windows classique', 'light', 'strip', 'full', False),
}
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
  const flip = c => {
    const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
    const x = fl((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / W[0]), y = fl(0.2126729 * r + 0.7151522 * g + 0.072175 * b), z = fl((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / W[2]);
    const L = 21.247 + (100 - (116 * y - 16)) * 0.78753, A = 500 * (x - y), B = 200 * (y - z);
    const Y = (L + 16) / 116, X = fi(Y + A / 500) * W[0], Z = fi(Y - B / 200) * W[2], Yl = fi(Y);
    return [gam(3.2404542 * X - 1.5371385 * Yl - 0.4985314 * Z), gam(-0.969266 * X + 1.8760108 * Yl + 0.041556 * Z), gam(0.0556434 * X - 0.2040259 * Yl + 1.0572252 * Z)];
  };
  const css = c => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  const dark = [31, 31, 31];
  if (opt.style === 'strip') document.querySelectorAll('style').forEach(s => s.remove());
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
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const out = { text: [], images: [], bars: [] };
  for (const el of document.body.querySelectorAll('*')) {
    const cs = getComputedStyle(el), box = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || !box.width || !box.height) continue;
    const txt = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').replace(/[\s\u00a0·]+/g, ' ').trim();
    const px = parseFloat(cs.fontSize);
    if (txt && px > 1) {
      const fg = rgb(cs.color), bs = backs(el), r = Math.min(...bs.map(b => ratio(fg, b)));
      const worst = bs.reduce((a, b) => ratio(fg, b) < ratio(fg, a) ? b : a);
      const big = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight) >= 700);
      out.text.push({ t: txt.slice(0, 48), px, r: Math.round(r * 100) / 100, need: big || px < 12.5 || opt.invert !== 'none' ? 3 : 4.5, fg: hex(fg), bg: hex(worst) });
    }
    if (el.tagName === 'IMG' && opt.ink[el.getAttribute('data-file')]) {
      const ink = opt.ink[el.getAttribute('data-file')], bs = backs(el.parentElement);
      out.images.push({ t: el.getAttribute('data-file'), r: Math.round(Math.min(...bs.map(b => ratio(ink, b))) * 100) / 100, need: 3, fg: hex(ink), bg: hex(bs[0]) });
    }
    // a gauge: a cell at most 14 px high with a background, against the next cell of another colour
    // (fill against track; the mark, which has side borders, is judged on its own)
    const b = rgb(cs.backgroundColor);
    if (el.tagName === 'TD' && b && b[3] > 0.5 && box.height <= 14 && box.width >= 2) {
      const sib = [el.previousElementSibling, el.nextElementSibling].filter(x => x && x.getBoundingClientRect().width >= 1 && !(parseFloat(getComputedStyle(x).borderLeftWidth) >= 1)).map(x => rgb(getComputedStyle(x).backgroundColor)).filter(x => x && x[3] > 0.5 && hex(x) !== hex(b));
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
    """[(name, html document, its images written in imgdir as the mail attaches them)], {image: its letters' colour}"""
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
                # the bytes the mail attaches (send() › band_image gives the logos their dark backing)
                raw = mm.band_image(path) if hasattr(mm, 'band_image') else open(path, 'rb').read()
            except OSError:
                continue
            shown = os.path.join(imgdir, base)
            with open(shown, 'wb') as fh:
                fh.write(raw)
            if base not in ink:
                ink[base] = ink_of(raw)
            doc = doc.replace(f'src="cid:{mm.esc(base)}"', f'data-file="{mm.esc(base)}" src="file://{shown}"')
        out.append((name, doc))
    return out, {k: v for k, v in ink.items() if v}


def run(repo=ROOT, shots=None, width=390):
    res = {}
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        docs, ink = mails(tmp, repo)
        br = pw.chromium.launch()
        for name, doc in docs:
            f = os.path.join(tmp, name + '.html')
            with open(f, 'w') as fh:
                fh.write(doc)
            for cid, (_, scheme, style, invert, og) in CLIENTS.items():
                ctx = br.new_context(viewport={'width': width, 'height': 900}, device_scale_factor=2 if shots else 1, color_scheme=scheme)
                page = ctx.new_page()
                page.goto('file://' + f)
                page.wait_for_load_state('load')
                res[name, cid] = page.evaluate(SIM_JS, {'style': style, 'pcs': cid == 'apple_dark' or cid == 'light', 'invert': invert, 'og': og, 'canvas': CANVAS[invert], 'ink': ink})
                if shots:
                    os.makedirs(shots, exist_ok=True)
                    page.screenshot(path=os.path.join(shots, f'{name}_{cid}.jpg'), full_page=True, type='jpeg', quality=82)
                ctx.close()
        br.close()
    return res


def failures(res):
    out = []
    for (name, cid), r in res.items():
        for kind in ('text', 'images', 'bars'):
            for x in r[kind]:
                if x['r'] < x['need']:
                    out.append(f"{name} · {cid} · {kind}: « {x['t']} » {x['fg']} on {x['bg']} = {x['r']}:1 (needs {x['need']}:1)")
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
    bad = failures(res)
    seen = []
    for b in bad:
        if b not in seen:
            seen.append(b)
    for b in seen if '--all' in a else seen[:60]:
        print('FAIL', b)
    if seen:
        print(f'FAIL: {len(seen)} text(s), logo(s) or bar(s) unreadable in a simulated dark mode')
        return 1
    print(f'OK: both mails readable in {len(CLIENTS)} simulated mail clients ({sum(len(r["text"]) for r in res.values())} texts measured)')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
