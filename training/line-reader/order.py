"""The order in which the letters of a Uyghur line stand on the page.

The reader looks along a line from left to right and names every letter it
sees, so that is how its lessons have to be written down. In the app,
src/ocr/neural/decode.js turns the answers round again.
"""
from bidi import algorithm as bidi


def shown(text):
    """The characters of a right-to-left line, from the left edge to the right.

    Numbers and Latin words come out the way they are read. A bracket keeps
    its own character: "(" stays "(", although it is drawn like ")".
    """
    storage = bidi.get_empty_storage()
    storage['base_level'], storage['base_dir'] = 1, 'R'
    bidi.get_embedding_levels(text, storage, False, False)
    bidi.explicit_embed_and_overrides(storage, False)
    bidi.resolve_weak_types(storage, False)
    bidi.resolve_neutral_types(storage, False)
    bidi.resolve_implicit_levels(storage, False)
    bidi.reorder_resolved_levels(storage, False)
    return ''.join(character['ch'] for character in storage['chars'])
