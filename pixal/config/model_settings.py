"""Companion settings: checkpoint override, then family, then recipe default."""

RECIPE_DEFAULT = "recipe_default"


def model_key(name):
    return str(name or "").strip().replace("/", "\\").casefold()


def model_preferences(cfg, model):
    return next((value for name, value in (cfg.get("model_settings") or {}).items()
                 if model_key(name) == model_key(model)), {})


def effective_model_preferences(cfg, model, profile):
    family = next((fields for name, fields in (cfg.get("model_family_settings") or {}).items()
                   if model_key(name) == model_key(profile)), {})
    effective = dict(family)
    for slot, choice in model_preferences(cfg, model).items():
        if choice:
            effective[slot] = "" if choice == RECIPE_DEFAULT else choice
    return effective
