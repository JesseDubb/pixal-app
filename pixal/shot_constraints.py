"""Conservative, model-independent facts extracted from a visual brief.

This is a small extensible vocabulary, not a claim of general language parsing.
Rules constrain requested content; they never supply a random scene or wardrobe.
Unknown concepts remain the director's responsibility. Explicit close crops win
over generic outfit visibility so detail studies remain possible.
"""
from __future__ import annotations

import re


# Name, region, accepted written forms. Unusual combinations are legal: the
# layer graph decides occlusion, not a fashion whitelist or fixed dress order.
GARMENTS = (
    ('crop top', 'upper', r'crop(?:ped)?[ -]tops?'),
    ('shirt', 'upper', r'(?:t[ -]shirts?|shirts?|button[ -](?:down|up)s?)'),
    ('blouse', 'upper', r'blouses?'),
    ('jacket', 'upper', r'jackets?'),
    ('blazer', 'upper', r'blazers?'),
    ('coat', 'whole', r'(?:overcoats?|coats?|trench(?:[ -]coats?)?)'),
    ('sweater', 'upper', r'(?:sweaters?|jumpers?|pullovers?)'),
    ('cardigan', 'upper', r'cardigans?'),
    ('hoodie', 'upper', r'(?:hoodies?|hooded sweatshirts?)'),
    ('sweatshirt', 'upper', r'sweatshirts?'),
    ('turtleneck', 'upper', r'(?:turtlenecks?|roll[ -]necks?)'),
    ('corset', 'upper', r'corsets?'),
    ('vest', 'upper', r'(?:vests?|waistcoats?)'),
    ('bra', 'upper', r'(?:bras?|bralettes?)'),
    ('shorts', 'lower', r'(?:shorts|hot[ -]?pants)'),
    ('trousers', 'lower', r'(?:trousers|pants|slacks)'),
    ('jeans', 'lower', r'jeans'),
    ('skirt', 'lower', r'skirts?'),
    ('dress', 'whole', r'dress(?:es)?'),
    ('jumpsuit', 'whole', r'(?:jumpsuits?|rompers?)'),
    ('leggings', 'lower', r'leggings'),
    ('tights', 'lower', r'(?:tights|pantyhose)'),
    ('stockings', 'lower', r'stockings'),
    ('socks', 'feet', r'socks'),
    ('boots', 'feet', r'boots?'),
    ('sneakers', 'feet', r'(?:sneakers?|trainers?)'),
    ('heels', 'feet', r'(?:heels|pumps|stilettos?)'),
    ('sandals', 'feet', r'sandals?'),
    ('scarf', 'accessory', r'(?:scarves|scarfs?)'),
    ('hat', 'head', r'(?:hats?|berets?|beanies?)'),
    ('belt', 'accessory', r'belts?'),
    ('gloves', 'accessory', r'gloves'),
    ('necklace', 'accessory', r'necklaces?'),
    ('earrings', 'accessory', r'earrings'),
)

# Only concrete visible task requirements. No mandatory atmosphere/props beyond
# those which make an explicitly named activity readable.
ACTIVITIES = (
    ('video gaming', r'(?:play\w*[^.!?\n]{0,55}(?:mario|nintendo|video games?|playstation)|gaming)',
     [('controller', r'(?:controller|gamepad|joypad)'), ('game display', r'(?:television|\btv\b|screen|monitor|display)')],
     'Stage the player facing the display. Make the active controls and display readable in one plausible view.'),
    ('cake making', r'(?:bak\w*[^.!?\n]{0,30}cake|decorat\w*[^.!?\n]{0,30}cake|frost\w*[^.!?\n]{0,30}cake)',
     [('cake or cake preparation', r'(?:cake|batter)')],
     'Choose one stage of cake making. Show its actual working material and one physically possible task; outfit and face must not replace the activity.'),
    ('reading', r'(?:\bread(?:ing|s)?\b|\breading a (?:book|letter))',
     [('reading material', r'(?:book|page|letter|magazine|newspaper|tablet|e[ -]?reader|phone|sheet music|screen)')],
     'The reading surface faces the reader. Place the gaze on it; do not show the far side as readable from the wrong viewpoint.'),
    ('guitar playing', r'play\w*[^.!?\n]{0,30}guitar',
     [('guitar', r'guitar')],
     'Place the instrument against the body; the fretting and strumming hands have distinct jobs.'),
    ('piano playing', r'play\w*[^.!?\n]{0,30}piano',
     [('piano', r'(?:piano|keyboard)')],
     'Seat the player within reach of the keys. Keep instrument geometry and hand positions consistent.'),
)

COLOURS = (r'\b(?:(?:cobalt|electric|powder|ink)[ -]blue|(?:lime|sage|forest|bottle)[ -]green|'
           r'(?:cherry|brick)[ -]red|burnt[ -]orange|(?:hot|dusty|blush)[ -]pink|'
           r'cobalt|lime|tangerine|oxblood|charcoal|sage|chocolate|lavender|lilac|'
           r'black|white|red|blue|navy|green|yellow|orange|purple|pink|brown|grey|gray|'
           r'cream|ivory|beige|burgundy|teal|silver|gold)\b')
MATERIALS = r'\b(?:leather|denim|silk|wool|lace|cotton|linen|velvet|suede|chiffon|organza|satin|tweed|cashmere|vinyl|mesh|brocade|corduroy|nylon|tulle)\b'


def positive_context(text, start):
    """Recognize nearby exclusions without pretending to parse arbitrary prose."""
    prefix = re.split(r'[.!?;\n]', text[:start])[-1]
    return not re.search(r"\b(?:no|without|avoid|never|exclude|excluding|remove|not|don't|do not)\b[^,]{0,75}$", prefix, re.I)


def requested(text, pattern):
    return any(positive_context(text, match.start()) for match in re.finditer(pattern, text, re.I))


def contract_for(request):
    garments = []
    occupied = []
    for name, region, pattern in GARMENTS:
        matches = [m for m in re.finditer(r'\b(?:' + pattern + r')\b', request, re.I)
                   if positive_context(request, m.start()) and
                   not any(m.start() < end and start < m.end() for start, end in occupied)]
        if matches:
            for match in matches:
                phrase = re.split(r'[,.;]|\b(?:and|over|under|with|wearing)\b', request[:match.start()], flags=re.I)[-1]
                phrase = ' '.join(phrase.split()[-5:])
                colours = re.findall(COLOURS, phrase, re.I)
                materials = re.findall(MATERIALS, phrase, re.I)
                tail = re.split(r'[,.;]|\b(?:and|over|under|with)\b', request[match.end():match.end()+35], flags=re.I)[0]
                garments.append({'name':name, 'region':region, 'pattern':pattern,
                                 'colour':colours[-1].lower() if colours else None,
                                 'material':materials[-1].lower() if materials else None,
                                 'open':bool(re.search(r'\b(?:open|unbuttoned|unzipped)\b', phrase + ' ' + tail, re.I)),
                                 'cut': ' '.join(re.findall(r'\b(?:vintage|modern|oversized|fitted|high-waisted|low-rise|wide-leg|straight-leg|ultra-skinny|skinny|mini|midi|maxi|A-line|bias-cut|double-breasted|thigh-high|booty|platform|sheer|pleated|ribbed|cropped|sleeveless|floral|polka-dot|pinstriped|houndstooth|plaid|distressed|asymmetric|sequined|ruched)\b', phrase, re.I)),
                                 'start':match.start(), 'end':match.end()})
            occupied.extend(m.span() for m in matches)
    framing = None
    for name, pattern in (
        ('full_body', r'\b(?:full[ -]body|head[ -]to[ -]toe)\b'),
        ('knees_up', r'\b(?:knees?[ -]up|three[ -]quarter(?:s)? (?:crop|shot|composition))\b'),
        ('waist_up', r'\bwaist[ -]up\b'),
        ('close_up', r'\bclose[ -]up\b'),
    ):
        if requested(request, pattern):
            framing = name
            break
    activities = [{'name':name,'objects':objects,'guidance':guidance}
                  for name, pattern, objects, guidance in ACTIVITIES if requested(request, pattern)]
    names = re.findall(r'(?<!\w)@([\w-]+)', request)
    names += re.findall(r'"([^"\n]{1,100})"', request)
    names += re.findall(r'\b(?:Super Mario(?:\s+64)?|Mario\s+64|Nintendo\s+64|N64|PlayStation\s*\d|Game Boy)\b', request, re.I)
    return {'framing':framing, 'garments':garments, 'activities':activities,
            'names':list(dict.fromkeys(names))}


def bind_requested_wardrobe(shot, request):
    """Bind a single person's explicitly requested garments from source facts.

    The model can style unspecified details but cannot replace a red shirt with
    a blue one. Keep compliant descriptions; restore only missing/broken locks.
    Multi-person attribution is deliberately left to validation, not guessed.
    """
    subjects = shot.get('subjects') if isinstance(shot, dict) else None
    if not isinstance(subjects, list) or len(subjects) != 1 or not isinstance(subjects[0], dict):
        return []
    wardrobe = subjects[0].get('wardrobe')
    camera = shot.get('camera') or {}
    if not isinstance(wardrobe, list) or not all(isinstance(g, dict) and isinstance(g.get('description'), str) for g in wardrobe):
        return []
    contract = contract_for(request)
    bindings, bound = [], []
    for asked in contract['garments']:
        matches = [g for g in wardrobe if re.search(r'\b(?:' + asked['pattern'] + r')\b', g['description'], re.I)]
        if len(matches) > 1:
            continue  # ambiguous repeated garments need model attention
        existing = matches[0] if matches else None
        exact = existing is not None
        if existing:
            for key in ('colour','material'):
                value = asked[key]
                pattern = 'gr[ae]y' if value in ('grey','gray') else value
                exact = exact and (not value or bool(re.search(r'\b' + pattern + r'\b', existing['description'], re.I)))
            if asked['open']:
                exact = exact and bool(re.search(r'\b(?:open|unbuttoned|unzipped|unfastened)\b', existing['description'], re.I))
        if not exact:
            plural = asked['name'] in ('shorts','trousers','jeans','boots','sneakers','heels','sandals','leggings','tights','stockings','socks','gloves','earrings')
            description = ' '.join(filter(None, ['Open' if asked['open'] and plural else 'An open' if asked['open'] else '' if plural else 'A',
                asked['colour'], asked['cut'], asked['material'], asked['name']]))
            description = description[0].upper() + description[1:]
            if existing is None:
                base = 'requested_' + asked['name'].replace(' ', '_')
                gid = base
                while any(g.get('id') == gid for g in wardrobe):
                    gid += '_2'
                outside = (camera.get('framing') in ('close_up','waist_up') and asked['region'] in ('lower','feet') or
                           camera.get('framing') == 'knees_up' and asked['region'] == 'feet')
                existing = {'id':gid,'description':description,'region':asked['region'],
                            'visibility':'outside' if outside else 'visible','over':[],'conceals':[]}
                wardrobe.append(existing)
            else:
                existing['description'] = description
            bindings.append('Bound requested ' + asked['name'] + ' from the user brief')
        bound.append((asked, existing))
    # Only explicit prose relationships, never a fixed fashion hierarchy.
    bound.sort(key=lambda pair: pair[0]['start'])
    for (outer, outer_g), (inner, inner_g) in zip(bound, bound[1:]):
        between = request[outer['end']:inner['start']]
        if re.search(r'\bover\b', between, re.I) and isinstance(outer_g.get('over'), list):
            if inner_g.get('id') not in outer_g['over']:
                outer_g['over'].append(inner_g.get('id'))
        elif re.search(r'\bunder\b', between, re.I) and isinstance(inner_g.get('over'), list):
            if outer_g.get('id') not in inner_g['over']:
                inner_g['over'].append(outer_g.get('id'))
    return bindings


def brief_for(contract):
    """Small precomputed obligations, not another long prompting essay."""
    lines = []
    if contract['framing']:
        lines.append('Requested framing: ' + contract['framing'])
    elif any(g['region'] == 'feet' for g in contract['garments']):
        lines.append('The requested footwear needs a composition that includes the feet.')
    elif any(g['region'] == 'lower' for g in contract['garments']):
        lines.append('Include the requested lower garments in the composition; a face/waist crop loses the outfit.')
    if contract['garments']:
        lines.append('Requested garments: ' + ', '.join(' '.join(filter(None, [
            'open' if g['open'] else None, g['colour'], g['material'], g['name']])) for g in contract['garments']))
    if contract['names']:
        lines.append('Preserve these named/quoted details: ' + ', '.join(contract['names']))
    lines.extend(a['guidance'] for a in contract['activities'])
    return '\n'.join(lines)


def check_contract(shot, scene, request):
    contract = contract_for(request)
    issues = []
    framing = shot['camera']['framing']
    explicit_crop = contract['framing'] in ('close_up', 'waist_up', 'knees_up')
    if contract['framing'] and framing != contract['framing']:
        issues.append('Use the requested ' + contract['framing'] + ' framing.')
    visible_garments = [g['description'] for s in shot['subjects'] for g in s['wardrobe']
                       if g['visibility'] in ('visible', 'partial')]
    if not shot['subjects']:
        # Product photography can put clothes on a hanger/table, with no actor.
        # Validate those requested attributes against the visible object/setting.
        visible_garments = [shot['setting']] + [o['description'] for o in shot['objects']
                                               if o['visibility'] in ('visible','partial')]
    for garment in contract['garments']:
        # A requested tight crop can deliberately hide lower garments. Without
        # that instruction, the camera must accommodate the requested outfit.
        outside = (framing in ('close_up', 'waist_up') and garment['region'] in ('lower', 'feet') or
                   framing == 'knees_up' and garment['region'] == 'feet')
        if explicit_crop and outside:
            continue
        matches = [description for description in visible_garments
                   if re.search(r'\b(?:' + garment['pattern'] + r')\b', description, re.I)]
        if not matches:
            issues.append('Show the requested ' + garment['name'] + ' in the wardrobe and choose a crop that includes it.')
            continue
        for attribute in ('colour', 'material'):
            value = garment[attribute]
            pattern = 'gr[ae]y' if value in ('grey','gray') else value
            if value and not any(re.search(r'\b' + pattern + r'\b', description, re.I) for description in matches):
                issues.append('Keep the requested ' + value + ' ' + garment['name'] + '; do not transfer its ' + attribute + ' to another garment.')
        if garment['open'] and not any(re.search(r'\b(?:open|unbuttoned|unzipped|unfastened)\b', description, re.I) for description in matches):
            issues.append('Keep the requested ' + garment['name'] + ' open so its underlayers remain visible.')
    normalize = lambda value: ' '.join(re.findall(r'\w+', value.lower()))
    for name in contract['names']:
        if normalize(name) not in normalize(scene):
            issues.append('Preserve the named detail ' + repr(name) + ' in the visible caption.')
    if not explicit_crop:
        visible_objects = ' '.join(o['description'] for o in shot['objects'] if o['visibility'] in ('visible', 'partial'))
        for activity in contract['activities']:
            for label, pattern in activity['objects']:
                if not re.search(pattern, visible_objects, re.I):
                    issues.append(activity['name'] + ': show the actual ' + label + ' as a visible object, not only an activity label.')
    return issues
