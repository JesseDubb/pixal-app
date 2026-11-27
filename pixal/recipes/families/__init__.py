"""Model families, one package each.

`spec.py` holds what Pixal knows about the family as plain data - its parts,
dials, lanes and sampler presets - and pixal/recipes/registry.py composes the
public tables from them. `build.py` is the family's pure graph assembler where
one has been extracted from server.py (Z-Image so far).
"""
