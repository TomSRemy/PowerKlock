#!/usr/bin/env python3
"""v19: captions from texte/texte_v18.md word for word; every bullet longer than about 80 characters is split into
successive one-row lines at natural breaks (comma, colon, semicolon, sentence end), words and order unchanged.
Writes D['captions'] (full bullets, {y:…}/{g:…} keywords) and D['captionLines'] (the pieces), and texte/texte_v19_lignes.md."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
IDS = 'titre c1 c2 f1 v1 v2 e1 e2 s1 s2 s3 a1 a2 a3 r1 r2 m1 m2 m3 p1 p2 q1 q2 g1 g2 n1 k1 k2 k3'.split()
GREEN = {'Corriger ses positions le jour même', 'nos voisins nous ont aidés', 'reliée à ses voisins'}
MAX = 80
plain = lambda t: re.sub(r'\{[ryg]:([^}]*)\}', r'\1', t)

def split(text):
    if len(plain(text)) <= MAX: return [text]
    # candidate breaks: after ", " ": " "; " ". " "? " outside {…} (natural), else any space outside {…} (penalised)
    cands, depth = [], 0
    for i, ch in enumerate(text):
        depth += ch == '{'; depth -= ch == '}'
        if depth == 0 and ch in ',:;.?' and text[i + 1:i + 2] == ' ': cands.append((i + 1, 0))
        elif depth == 0 and ch == ' ' and text[i - 1] not in ',:;.?«' and text[i + 1:i + 2] not in ':;?!»': cands.append((i, 1))
    def go(start):
        rest = text[start:].strip()
        if len(plain(rest)) <= MAX: return (0, [rest])
        opts = []
        for c, pen in cands:
            if c <= start: continue
            piece = text[start:c].strip()
            if len(plain(piece)) > MAX: break
            if len(plain(piece)) < 14: continue
            r = go(c)
            if r: opts.append((r[0] + 30 + 200 * pen + abs(len(plain(piece)) - 60) / 10, [piece] + r[1]))
        return min(opts, key=lambda o: o[0]) if opts else None
    out = go(0)
    assert out, ('no split for', text)
    return out[1]

lines = [ln[2:].strip() for ln in open(os.path.join(HERE, 'texte', 'texte_v18.md'), encoding='utf-8') if ln.startswith('- ')]
assert len(lines) == len(IDS)
caps, pieces, md = [], {}, ['# Texte v19 : légendes découpées en lignes courtes (une ligne à l\'écran à la fois)', '',
    'Source : texte_v18.md, mots et ordre inchangés. Chaque puce de la v18 de plus de 80 caractères est coupée à une',
    'ponctuation (virgule, deux-points, point-virgule, fin de phrase). Les mots en gras gardent leur couleur sur leur ligne.', '']
for cid, text in zip(IDS, lines):
    text = re.sub(r'\*\*(.+?)\*\*', lambda m: '{%s:%s}' % ('g' if m.group(1) in GREEN else 'y', m.group(1)), text)
    ps = split(text)
    assert ' '.join(ps) == text, (cid, ps)
    caps.append([cid, text]); pieces[cid] = ps
    md.append(f'## {cid}')
    md += [f'{i + 1}. ' + re.sub(r'\{[ryg]:([^}]*)\}', r'**\1**', p) + f'  ({len(plain(p))} car.)' for i, p in enumerate(ps)]
    md.append('')
D['captions'] = caps; D['captionLines'] = pieces
json.dump(D, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
open(os.path.join(HERE, 'texte', 'texte_v19_lignes.md'), 'w', encoding='utf-8').write('\n'.join(md))
n = sum(len(v) for v in pieces.values()); print(n, 'lines, max', max(len(plain(p)) for v in pieces.values() for p in v), 'chars')
