#!/usr/bin/env python3
"""v21: captions live in their own file, so the wording can change without touching the screens.
  python3 build_v21.py [texte/texte_v21.md]   ->  captions_v21.json
Reads the « ## section » headings and the « - caption » bullets, word for word. **bold** becomes {c:…} where c is the
highlight colour: r red (imbalance price, electricity shortfall), p pink (consumption), s solar yellow, b blue (exchanges),
y brand yellow (everything else). film_v21.js maps the captions of each section onto the screens of that section
(one caption per screen when the counts match, otherwise spread evenly) and sizes each caption from its length (rythme.js)."""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join('texte', 'texte_v21.md')
RULES = [  # first match wins; tested on the bold words, then the section title gives the default
    (r'4 711|il manque|manque|plus de 10 GW|4,3 GW|déficit', 'r'),
    (r'GW de plus|consomm', 'p'),
    (r'5,8 GW|9,3|solaire|nuage', 's'),
    (r'GW de moins|export|import|interconnexion|voisin', 'b'),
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
        text = re.sub(r'\*\*(.+?)\*\*', lambda m: '{%s:%s}' % (colour(m.group(1), sec['title']), m.group(1)), ln[2:].strip())
        sec['captions'].append(text)
out = {'source': src, 'sections': sections}
json.dump(out, open(os.path.join(HERE, 'captions_v21.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
n = sum(len(s['captions']) for s in sections)
print(len(sections), 'sections,', n, 'captions, longest',
      max(len(re.sub(r'\{[a-z]:([^}]*)\}', r'\1', t)) for s in sections for t in s['captions']), 'chars')
for s in sections: print(' ', len(s['captions']), s['title'])
