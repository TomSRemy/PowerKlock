#!/usr/bin/env python3
"""v21 storyboard: one page per caption (frame 0.4 s before the caption changes, once the screen is complete), with its
section, its timing and the exact caption text. Reads rythme_v21.txt (written by enregistrer.js); writes storyboard_v21.pdf.
  python3 storyboard_v21.py [rythme_v21.txt] [storyboard_v21.pdf]"""
import os, re, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__))
ryt = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'rythme_v21.txt')
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'storyboard_v21.pdf')
rows, L = [], open(ryt, encoding='utf-8').read().split('\n')
for i, ln in enumerate(L):
    m = re.match(r'^(s\d+\.\d+)\s+([\d.]+)\s+([\d.]+)  (.+)$', ln)
    if m and i + 1 < len(L) and L[i + 1].strip().startswith('['):
        rows.append((m.group(1), float(m.group(2)), float(m.group(3)), m.group(4), L[i + 1].strip()[1:].split(' · ')[0]))
tmp = tempfile.mkdtemp()
times = ','.join('%.2f' % (st + du - 0.4) for _, st, du, _, _ in rows)
subprocess.run(['node', os.path.join(HERE, 'enregistrer.js'), '--frames', times, '--dir', tmp, '--scale', '0.5', '--rythme', os.path.join(tmp, 'r.txt')], capture_output=True, text=True, check=True)
font = lambda s, b=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if b else ''), s)
pages = []
for i, (cid, st, du, plain, sec) in enumerate(rows):
    pg = Image.new('RGB', (1240, 877), 'white'); dr = ImageDraw.Draw(pg)
    dr.text((40, 26), 'Storyboard v21 · « 7 décembre : quand la prévision décroche » · ' + sec, font=font(18), fill='#555')
    dr.text((40, 56), f'{i + 1} / {len(rows)} · {cid} · {st:.1f} s → {st + du:.1f} s ({du:.1f} s)', font=font(24, True), fill='#111')
    im = Image.open(os.path.join(tmp, 'f_%.2f.jpg' % (st + du - 0.4))).resize((1000, 562), Image.LANCZOS); pg.paste(im, (120, 100))
    y, line = 690, ''
    for w in plain.split(' '):
        t = (line + ' ' + w).strip()
        if dr.textlength(t, font=font(22)) > 1140: dr.text((50, y), line, font=font(22), fill='#111'); y += 32; line = w
        else: line = t
    dr.text((50, y), line, font=font(22), fill='#111')
    pages.append(pg)
pages[0].save(out, save_all=True, append_images=pages[1:], resolution=100)
print(out, len(pages), 'pages')
