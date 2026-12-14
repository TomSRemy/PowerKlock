#!/usr/bin/env python3
"""v18: captions from texte/texte_v18.md, word for word (one bullet = one caption line, in order).
**bold** keywords become {y:…} (yellow) or {g:…} (green, for the ones that help); writes D['captions'] in film_data.json.
Then: node enregistrer.js --out apercu_v18.mp4 (preview) and python3 storyboard_v18.py (PDF)."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
IDS = 'titre c1 c2 f1 v1 v2 e1 e2 s1 s2 s3 a1 a2 a3 r1 r2 m1 m2 m3 p1 p2 q1 q2 g1 g2 n1 k1 k2 k3'.split()
GREEN = {'Corriger ses positions le jour même', 'nos voisins nous ont aidés', 'reliée à ses voisins'}
lines = [ln[2:].strip() for ln in open(os.path.join(HERE, 'texte', 'texte_v18.md'), encoding='utf-8') if ln.startswith('- ')]
assert len(lines) == len(IDS), (len(lines), lines)
caps = []
for cid, text in zip(IDS, lines):
    text = re.sub(r'\*\*(.+?)\*\*', lambda m: '{%s:%s}' % ('g' if m.group(1) in GREEN else 'y', m.group(1)), text)
    caps.append([cid, text])
D['captions'] = caps
json.dump(D, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
for c, t in caps: print(c, len(re.sub(r'\{[ryg]:|\}', '', t)), t)
