const key = (value) => String(value || "").replaceAll("/", "\\").toLowerCase();
export const RECIPE_DEFAULT = "recipe_default";

export const assetSize = (bytes) => Number.isFinite(bytes) && bytes >= 0
  ? `${(bytes / 1e9).toFixed(2)} GB` : "Size unknown";

export function modelPreferences(preferences, model) {
  return preferences[model] || Object.entries(preferences)
    .find(([name]) => key(name) === key(model))?.[1] || {};
}

export function mergeModelPreferences(preferences, model, fields) {
  return { ...Object.fromEntries(Object.entries(preferences).filter(([name]) => key(name) !== key(model))),
    [model]: { ...modelPreferences(preferences, model), ...fields } };
}

export function familyAssetProfiles(models, inventory) {
  return [...new Set(models.map((model) => inventory?.models?.[model])
    .filter((profile) => profile && inventory?.profiles?.[profile]))];
}

export function assetChoices(items, selected, saving = false, inherit = false) {
  const choices = [{ id: "", label: inherit ? "Use family default" : "Recipe default", disabled: saving },
    ...(inherit ? [{ id: RECIPE_DEFAULT, label: "Recipe default", disabled: saving,
      description: "Use this recipe's original settings." }] : []),
    ...items.map((item) => ({ ...item,
      label: item.label + (item.installed ? "" : " · Not installed"),
      meta: assetSize(item.size),
      description: item.file || (item.source ? "Download below to use this file." : ""),
      disabled: saving || !item.installed,
    }))];
  const current = choices.find((item) => key(item.id) === key(selected));
  if (current) current.id = selected; // Retain the catalog's canonical spelling on future picks.
  else choices.push({ id: selected, label: "Selected file missing", disabled: true });
  return choices;
}

export function downloadableAssets(options) {
  return [...new Map(Object.values(options || {}).flat().filter((item) => item.download_id)
    .map((item) => [item.download_id, item])).values()];
}
