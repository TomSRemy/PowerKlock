#!/usr/bin/env python3
"""v20: captions from texte/texte_v20.md word for word. Each bullet is ONE caption (one whole sentence), shown on up to
two lines on screen (film.js chooses the line break at a comma, colon or between clauses). **bold** -> {y:…} / {g:…}.
Writes D['captions'] and D['captionLines'] (one piece per caption: the whole sentence)."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
IDS = ('titre c1 c2 f1 v1 e1 t1 t2 t3 s1 n1 n2 a1 a2 a3 r1 r2 r3 r4 m1 p1 p2 p3 q1 q2 q3 g1 g2 g3 g4 '
       'u1 k1 k2 k3 k4').split()
GREEN = {'corriger leurs positions le jour même', 'reliée à ses voisins', 'deux visages de l\'interconnexion européenne'}
lines = [ln[2:].strip() for ln in open(os.path.join(HERE, 'texte', 'texte_v20.md'), encoding='utf-8') if ln.startswith('- ')]
assert len(lines) == len(IDS), len(lines)
caps = []
for cid, text in zip(IDS, lines):
    text = re.sub(r'\*\*(.+?)\*\*', lambda m: '{%s:%s}' % ('g' if m.group(1) in GREEN else 'y', m.group(1)), text)
    caps.append([cid, text])
D['captions'] = caps; D['captionLines'] = {cid: [t] for cid, t in caps}
json.dump(D, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(caps), 'captions, longest', max(len(re.sub(r'\{[ryg]:([^}]*)\}', r'\1', t)) for _, t in caps), 'chars')
