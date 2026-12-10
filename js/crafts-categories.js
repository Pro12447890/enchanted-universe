/* Practical catalogue groups. Editorial picks and device-local opens are separate features. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EUCraftCategories = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const CORE = Object.freeze([
    'steelingot', 'rhodiumingot', 'astriumingot', 'flight_assembler',
    'rawjetfuelbucket', 'jetfuelbucket', 'oxygencilinders', 'oxygen_generator',
    'superarmor_helmet', 'superarmor_chestplate', 'superarmor_leggings', 'superarmor_boots',
    'germetised_superarmor_helmet', 'germetised_superarmor_chestplate',
    'germetised_superarmor_leggings', 'germetised_superarmor_boots', 'jetpack_chestplate',
    'telescope', 'rawvoiddebris', 'voiddebris', 'voidshard', 'voidremnantsingot'
  ]);
  const DEFINITIONS = Object.freeze([
    { id: 'editorial', ru: 'Популярное — выбор редакции', en: 'Popular — editorial picks' },
    { id: 'materials', ru: 'Материалы', en: 'Materials' },
    { id: 'tools', ru: 'Инструменты и устройства', en: 'Tools and devices' },
    { id: 'gear', ru: 'Снаряжение', en: 'Equipment' },
    { id: 'fuels', ru: 'Топливо и кислород', en: 'Fuel and oxygen' },
    { id: 'building', ru: 'Строительство', en: 'Building' },
    { id: 'wood', ru: 'Дерево', en: 'Wood' },
    { id: 'new', ru: 'Новые рецепты', en: 'New recipes' }
  ]);
  const path = id => String(id || '').split(':').pop().toLowerCase();
  const wood = id => /(?:^|_)(?:wood|log|planks|leaves|sapling|fence|boat|sign|door|trapdoor)(?:_|$)/.test(path(id))
    || /^(?:ashy|gold|night|windy|scarlet|frosty)_tree_/.test(path(id));
  const gear = id => /(?:helmet|chestplate|leggings|boots|spacesuit|superarmor|germetised|jetpack)/.test(path(id));
  const fuels = id => /(?:fuel|oil_bucket|oxygen|oxygencilinder|oxygengenerator)/.test(path(id));
  const tools = id => /(?:pickaxe|shovel|sword|axe|hoe|telescope|assembler|generator|detector|machine)/.test(path(id));
  const materials = id => /(?:ingot|nugget|shard|debris|remnant|steel|raw(?:_|[a-z])|dust|plate|wire)/.test(path(id));
  function create(data, guide, options) {
    const recipes = data.recipes || [];
    const baseline = new Set(options?.baselineRecipeIds || []);
    const fresh = new Set(options?.newRecipeIds || recipes.filter(r => baseline.size && !baseline.has(r.id)).map(r => r.id));
    // Exact IDs can be supplied from the final exporter; matching never creates a recipe.
    const progression = options?.progressionIds || CORE;
    const ranks = new Map(progression.map((id, index) => [path(id), index]));
    const editorial = recipe => ranks.has(path(recipe.result?.id)) && !wood(recipe.result?.id);
    function matches(recipe, category) {
      const id = recipe.result?.id;
      switch (category) {
        case 'editorial': return editorial(recipe);
        case 'materials': return materials(id) && !wood(id) && !gear(id);
        case 'tools': return tools(id) && !gear(id);
        case 'gear': return gear(id);
        case 'fuels': return fuels(id);
        case 'building': return recipe.bookCategory === 'building' || recipe.bookCategory === 'blocks';
        case 'wood': return wood(id);
        case 'new': return fresh.has(recipe.id);
        case '': case undefined: case null: return true;
        default: return false;
      }
    }
    function priority(recipe) {
      const id = path(recipe.result?.id);
      const core = ranks.get(id);
      if (core !== undefined) return core;
      const old = typeof guide?.priority === 'function' ? Number(guide.priority(recipe)) || 0 : 0;
      // The complete catalogue stays accessible; wood variants follow other progression and utility recipes.
      return (wood(id) ? 100000 : gear(id) || tools(id) || fuels(id) ? 1000 : materials(id) ? 2000 : 3000) + old;
    }
    return Object.freeze({
      matches, priority,
      available: () => DEFINITIONS.filter(def => recipes.some(recipe => matches(recipe, def.id))),
      editorialIds: () => recipes.filter(editorial).map(recipe => recipe.id),
      isWood: recipe => wood(recipe.result?.id)
    });
  }
  return Object.freeze({ create, DEFINITIONS, CORE });
});
