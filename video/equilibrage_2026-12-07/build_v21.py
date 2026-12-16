#!/usr/bin/env python3
"""v21: captions live in their own file, so the wording can change without touching the screens.
  python3 build_v21.py [texte/texte_v21.md]   ->  captions_v21.json
Reads the « ## section » headings and the « - caption » bullets, word for word. **bold** becomes {c:…} where c is the
highlight colour: r red (imbalance price, electricity shortfall), p pink (consumption), s solar yellow, b blue (exchanges),
y brand yellow (everything else). film_v21.js maps the captions of each section onto the screens of that section
(one caption per screen when the counts match, otherwise spread evenly) and sizes each caption from its length (rythme.js).
A bullet may start with « [3] » or « [2-3] » to choose its screen(s) in the section; the tag is not shown.
Screens: Le décryptage 1 card + tile 2016, 2 tile spot, 3 imbalance and spot prices, 4 frequency, 5 card with the three tiles ·
Erreur 1: 1 forecast, 2 actual, 3 gap at 14 h, 4 temperature map · Erreur 2: 1 forecast + sky forecast, 2 actual + real sky, 3 figures ·
Les erreurs s'additionnent: 1 stacked gaps, 2 one red area, 3 « plus de 10 GW » + bars · Le jour même: 1 exports, 2 intraday, 3 4,3 GW + plants ·
Pourquoi 4 711 €: 1 staircase, 2 reserve price up to 15 h, 3 its peak, 4 bar 4 476, 5 + 5 % = 4 711 · Et concrètement: 1 park, 2 600 € counter,
3 60 000 €, 4 corrected position · Et nos voisins: 1 map zooms out, 2 links, 3 3 Dec, 4 7 Dec, 5 both days."""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join('texte', 'texte_v21.md')
RULES = [  # first match wins; tested on the bold words, then the section title gives the default
    (r'4 711|4,3 GW', 'r'),  # red only for the imbalance price and the shortfall left at 15 h 15 (Tom, 15 Dec.)
    (r'GW de plus|consomm|7,2 GW|2 400 MW|éclairage', 'p'),
    (r'5,8 GW|9,3|solaire|nuage', 's'),
    (r'GW de moins|1,3 GW|export|import|interconnexion|voisin', 'b'),
]
def colour(bold, section):
    for rx, c in RULES:
        if re.search(rx, bold, re.I): return c
    return 'y'
sections, hook = [], None
for ln in open(os.path.join(HERE, src), encoding='utf-8'):
    ln = ln.rstrip('\n')
    if ln.startswith('## '): sections.append({'title': ln[3:].strip(), 'captions': []})
    elif ln.startswith('- ') and sections:
        sec = sections[-1]
        raw = ln[2:].strip(); tag = re.match(r'^\[(\d+)(?:-(\d+))?(?:\s*\+([\d.]+))?\]\s*', raw)
        if tag: raw = raw[tag.end():]
        text = re.sub(r'\*\*(.+?)\*\*', lambda m: '{%s:%s}' % (colour(m.group(1), sec['title']), m.group(1)), raw)
        text = text.replace(' | ', ' ')
        sec['captions'].append({'text': text, 'screens': [int(tag.group(1)), int(tag.group(2) or tag.group(1))], 'extra': float(tag.group(3) or 0)} if tag else text)
out = {'source': src, 'sections': sections}
json.dump(out, open(os.path.join(HERE, 'captions_v21.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
n = sum(len(s['captions']) for s in sections)
print(len(sections), 'sections,', n, 'captions, longest',
      max(len(re.sub(r'\{[a-z]:([^}]*)\}', r'\1', t)) for s in sections for t in (c if isinstance(c, str) else c['text'] for c in s['captions'])), 'chars')
for s in sections: print(' ', len(s['captions']), s['title'])
