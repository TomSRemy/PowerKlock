#!/usr/bin/env python3
"""v16: captions from texte/texte_v16.md (« … » verbatim, in order) with {r:…}/{y:…} highlights; data unchanged from v15."""
import json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
HL = {
    'c1': [('r', '4 711 €/MWh'), ('y', 'quatorze fois moins')], 'c2': [('y', 'deux fois')],
    'e1': [('r', '7,2 GW')], 'e2': [('y', "jusqu'à 2 °C de moins")], 's1': [('r', '5,8 GW')],
    's2': [('y', 'couvert aux trois quarts')], 'a1': [('y', 'dans le même sens'), ('r', 'plus de 10 GW à 14 h')],
    'a2': [('r', '4,3 GW')], 'p1': [('y', 'RTE doit puiser dans ses réserves')], 'p2': [('r', '14 458 €/MWh')],
    'p3': [('y', 'la moyenne'), ('r', '4 711 €/MWh')], 'g1': [('y', 'environ 6 100 €')], 'g2': [('r', 'environ 7 950 €')],
    'g3': [('r', 'environ −1 860 €')], 'f1': [('y', 'Le réseau a tenu.'), ('r', "près d'une demi-heure")],
    'k1': [('r', "jusqu'à 865 €/MWh")], 'k2': [('y', 'nos voisins nous ont aidés')],
}
caps = []
for ln in open(os.path.join(HERE, 'texte', 'texte_v16.md'), encoding='utf-8'):
    m = re.match(r'^- ([a-z0-9]+)(?: \[.*\])? : « (.*) »\s*$', ln)
    if not m: continue
    cid, text = m.group(1), m.group(2)
    if cid == 'k3': text = '{y:' + text + '}'
    for c, frag in HL.get(cid, []):
        assert frag in text, (cid, frag)
        text = text.replace(frag, '{%s:%s}' % (c, frag), 1)
    caps.append([cid, text])
assert [c for c, _ in caps] == 'c1 c2 e1 e2 s1 s2 a1 a2 p1 p2 p3 g1 g2 g3 f1 k1 k2 k3'.split(), caps
print(len(caps), 'captions:', ' '.join(c for c, _ in caps))
D['captions'] = caps
json.dump(D, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
