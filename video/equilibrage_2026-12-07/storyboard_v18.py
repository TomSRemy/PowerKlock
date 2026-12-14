#!/usr/bin/env python3
"""v18 storyboard: one page per caption line (frame 0.5 s before the line changes, once the visual is complete),
with its timing and the exact caption text. Uses enregistrer.js --frames; writes storyboard_v18.pdf."""
import json, os, re, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
caps = D['captions']; ids = [c for c, _ in caps]
tmp = tempfile.mkdtemp()
out = subprocess.run(['node', os.path.join(HERE, 'enregistrer.js'), '--frames', ','.join(ids), '--dir', tmp, '--scale', '0.5'], capture_output=True, text=True, check=True).stdout
info = {}
for ln in open(os.path.join(HERE, 'rythme_v18.txt'), encoding='utf-8'):
    p = ln.split()
    if len(p) >= 3 and p[0] in ids: info[p[0]] = (float(p[1]), float(p[2]))
font = lambda s, b=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if b else ''), s)
pages = []
for i, (cid, text) in enumerate(caps):
    plain = re.sub(r'\{[ryg]:([^}]*)\}', r'\1', text)
    st, du = info[cid]
    pg = Image.new('RGB', (1240, 877), 'white'); dr = ImageDraw.Draw(pg)
    dr.text((40, 26), 'Storyboard v18 · « 7 décembre : quand la prévision décroche »', font=font(18), fill='#555')
    dr.text((40, 56), f'{i + 1} / {len(caps)} · {cid} · {st:.1f} s → {st + du:.1f} s ({du:.1f} s)', font=font(24, True), fill='#111')
    im = Image.open(os.path.join(tmp, f'f_{cid}.jpg')).resize((1000, 562)); pg.paste(im, (120, 100))
    y, line = 690, ''
    for w in plain.split(' '):
        t = (line + ' ' + w).strip()
        if dr.textlength(t, font=font(22)) > 1140: dr.text((50, y), line, font=font(22), fill='#111'); y += 32; line = w
        else: line = t
    dr.text((50, y), line, font=font(22), fill='#111')
    pages.append(pg)
pages[0].save(os.path.join(HERE, 'storyboard_v18.pdf'), save_all=True, append_images=pages[1:], resolution=100)
print('storyboard_v18.pdf', len(pages), 'pages')
