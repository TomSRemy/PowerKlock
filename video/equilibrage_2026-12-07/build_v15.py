#!/usr/bin/env python3
"""v15: adds to film_data.json the verified RTE / PICASSO series kept in verif/ (see chiffres_verifies.md, 13-14 déc.)."""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__)); V = lambda f: json.load(open(os.path.join(HERE, 'verif', f)))
D = json.load(open(os.path.join(HERE, 'film_data.json')))
pr = V('rte_price_2026-12-07.json'); im = V('rte_imbalances_2026-12-07.json')['values']; pc = V('picasso_prix_fr_de_2026-12-07.json')['rows']
f = lambda x: None if x in (None, '') else float(x)
out = {
    'priceShort': [f(v['negativeData']) for v in pr['graphPRE']['values']],   # prix des écarts, acteurs en manque
    'pmpUp': [f(v.get('positiveData')) for v in pr['graphPMP']['values']],
    'shortMW': [round(-float(v['imbalance']) * 4) for v in im],                # manque du système, MW (MWh par quart d'heure × 4)
    'picasso': [[r['qh'], r['fr_pu0'], r['de_pu0']] for r in pc],
}
assert abs(out['priceShort'][61] - 4710.97) < 0.01 and out['shortMW'][57] == 4741 and out['shortMW'][61] == 4287
print('PMP 15h15', out['pmpUp'][61], '| 15h30', out['priceShort'][62], '| max short', max(out['shortMW']), 'at qh', out['shortMW'].index(max(out['shortMW'])))
D['v15'] = out
json.dump(D, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))

# ---- captions: texte/texte_final.md, « … » verbatim, with {r:…}/{y:…} highlights (one or two per caption)
import re
HL = {
    'c1': [('r', '4 711 €/MWh'), ('y', 'quatorze fois moins')], 'c1b': [('y', 'leur écart')],
    'c2': [('r', 'plus de 7 heures'), ('y', 'du jamais vu depuis au moins 2016')], 'c3': [('y', 'deux fois')],
    'e1': [('r', '7,2 GW')], 'e2': [('y', "environ un quart de l'écart")], 's1': [('r', '5,8 GW')],
    's2': [('y', 'couvert aux trois quarts')], 'a1': [('r', 'plus de 10 GW à 14 h')], 'a2': [('y', 'dans le même sens')],
    't1': [('y', 'difficile à racheter')], 't2': [('r', '4,3 GW à 15 h 15')], 'r1': [('y', "Une bonne part vient de l'étranger")],
    'r2': [('r', '853 MW')], 'p0': [('r', '4 711 €/MWh')], 'p1': [('r', '14 458 €/MWh')],
    'p2': [('y', 'la dernière offre appelée fixe le prix')], 'p3': [('y', 'la moyenne'), ('r', '4 711 €/MWh')],
    'f1': [('y', 'Le choc est resté financier')], 'g1': [('y', 'environ 6 100 €')], 'g2': [('r', 'environ 7 950 €')],
    'g3': [('r', 'environ −1 860 €')], 'k1': [('r', "jusqu'à 865 €/MWh")], 'k2': [('y', 'une bonne part du manque français')],
}
caps = []
for ln in open(os.path.join(HERE, 'texte', 'texte_final.md'), encoding='utf-8'):
    m = re.match(r'^- ([a-z0-9]+) \[(.*)\] : « (.*) »\s*$', ln)
    if not m: continue
    cid, text = m.group(1), m.group(3)
    if cid == 'k3': text = '{y:' + text + '}'
    for c, frag in HL.get(cid, []):
        assert frag in text, (cid, frag)
        text = text.replace(frag, '{%s:%s}' % (c, frag), 1)
    caps.append([cid, text])
print(len(caps), 'captions:', ' '.join(c for c, _ in caps))
D['captions'] = caps
json.dump(D, open(os.path.join(HERE, 'film_data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
