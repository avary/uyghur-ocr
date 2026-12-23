"""The order in which the letters of a Uyghur line stand on the page.

The reader looks along a line from left to right and names every letter it
sees, so that is how its lessons have to be written down. In the app,
src/ocr/neural/decode.js turns the answers round again.
"""
from bidi import algorithm as bidi

# Drawn the other way round where the text runs from right to left.
TURNED = dict(zip('()[]«»‹›<>≤≥{}', ')(][»«›‹><≥≤}{'))

# Around text that is to run from left to right, like a line of English.
LATIN_LINE = '\u202a{}\u202c'


def shown(text):
    """The characters of a right-to-left line, from the left edge to the right.

    Numbers and Latin words come out the way they are read. A bracket is named
    after what it is in a Uyghur line: "(" opens, and is drawn like ")". Among
    Latin words that picture is a ")", but the reader sees only the picture.
    """
    storage = bidi.get_empty_storage()
    storage['base_level'], storage['base_dir'] = 1, 'R'
    bidi.get_embedding_levels(text, storage, False, False)
    bidi.explicit_embed_and_overrides(storage, False)
    bidi.resolve_weak_types(storage, False)
    pair_brackets(storage['chars'])
    bidi.resolve_neutral_types(storage, False)
    bidi.resolve_implicit_levels(storage, False)
    bidi.reorder_resolved_levels(storage, False)
    return ''.join(TURNED.get(c['ch'], c['ch']) if c['level'] % 2 == 0 else c['ch'] for c in storage['chars'])


def pair_brackets(characters):
    """Both brackets of a pair run the same way: rule N0 of Unicode's algorithm, which this library leaves out."""
    waiting, pairs = [], []
    for i, c in enumerate(characters):
        if c['ch'] in '([{':
            waiting.append(i)
        elif c['ch'] in ')]}':
            for at in reversed(range(len(waiting))):
                if characters[waiting[at]]['ch'] == TURNED[c['ch']]:
                    pairs.append((waiting[at], i))
                    del waiting[at:]
                    break
    for first, last in sorted(pairs):
        if len({c['level'] for c in characters[first:last + 1]}) > 1:
            continue                                            # LATIN_LINE between them: they are no pair then
        line, other = 'RL' if characters[first]['level'] % 2 else 'LR'
        kinds = ['R' if c['type'] in ('AN', 'EN') else c['type'] for c in characters[:last]]
        inside = kinds[first + 1:]
        if line in inside:
            way = line
        elif other in inside:
            way = next((kind for kind in reversed(kinds[:first]) if kind in 'LR'), line)
        else:
            continue
        characters[first]['type'] = characters[last]['type'] = way
