#!/usr/bin/env python3
"""v19 storyboard: one page per on-screen caption line (frame 0.4 s before the line changes, once the visual is complete),
with its timing and the exact caption text. Uses enregistrer.js --frames; writes storyboard_v19.pdf."""
import json, os, re, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
rows = []
for ln in open(os.path.join(HERE, 'rythme_v19.txt'), encoding='utf-8'):
    m = re.match(r'^([a-z0-9]+)\.(\d+)\s+([\d.]+)\s+([\d.]+)  (.*)$', ln.rstrip('\n'))
    if m: rows.append((m.group(1), int(m.group(2)), float(m.group(3)), float(m.group(4)), m.group(5)))
tmp = tempfile.mkdtemp()
times = ','.join('%.2f' % (st + du - 0.4) for _, _, st, du, _ in rows)
subprocess.run(['node', os.path.join(HERE, 'enregistrer.js'), '--frames', times, '--dir', tmp, '--scale', '0.5', '--rythme', os.path.relpath(os.path.join(tmp, 'r.txt'), HERE)], capture_output=True, text=True, check=True)
font = lambda s, b=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if b else ''), s)
pages = []
for i, (cid, k, st, du, plain) in enumerate(rows):
    nk = sum(1 for r in rows if r[0] == cid)
    pg = Image.new('RGB', (1240, 877), 'white'); dr = ImageDraw.Draw(pg)
    dr.text((40, 26), 'Storyboard v19 · « 7 décembre : quand la prévision décroche »', font=font(18), fill='#555')
    dr.text((40, 56), f'{i + 1} / {len(rows)} · {cid}, ligne {k}/{nk} · {st:.1f} s → {st + du:.1f} s ({du:.1f} s)', font=font(24, True), fill='#111')
    im = Image.open(os.path.join(tmp, 'f_%.2f.jpg' % (st + du - 0.4))).resize((1000, 562)); pg.paste(im, (120, 100))
    y, line = 690, ''
    for w in plain.split(' '):
        t = (line + ' ' + w).strip()
        if dr.textlength(t, font=font(22)) > 1140: dr.text((50, y), line, font=font(22), fill='#111'); y += 32; line = w
        else: line = t
    dr.text((50, y), line, font=font(22), fill='#111')
    pages.append(pg)
pages[0].save(os.path.join(HERE, 'storyboard_v19.pdf'), save_all=True, append_images=pages[1:], resolution=100)
print('storyboard_v19.pdf', len(pages), 'pages')
