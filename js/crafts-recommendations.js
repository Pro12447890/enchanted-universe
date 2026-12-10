/* Curated routes reference real recipe outputs. Missing outputs are omitted, never fabricated. */
(function (root) {
  'use strict';
  const MOD = 'enchanted_universe:';
  const routes = [
    { id: 'materials',
      title: { ru: 'Материалы для оборудования', en: 'Materials for equipment' },
      why: { ru: 'Сталь нужна для сборщика полётов, кислородного оборудования и джетпака. Астрий даёт оборудованию энергию.',
             en: 'Steel is used in the flight assembler, oxygen equipment and jetpack. Astrium supplies equipment with energy.' },
      outputs: ['steelingot', 'astriumingot', 'rhodiumingot'],
      tip: { ru: 'Откройте ингредиент в рецепте, чтобы найти способы его изготовления.', en: 'Open an ingredient in a recipe to find ways to craft it.' } },
    { id: 'travel',
      title: { ru: 'Подготовка к космическому полёту', en: 'Prepare for space travel' },
      why: { ru: 'Начните со сборщика, затем подготовьте реактивное топливо. Перед вылетом проверьте топливо и энергию на карте, включая обратный путь.',
             en: 'Start with the flight assembler, then prepare jet fuel. Check fuel and energy on the map before launch, including the return trip.' },
      outputs: ['flight_assembler', 'rawjetfuelbucket', 'jetfuelbucket'],
      tip: { ru: 'Ракета: 8 плит из гладкого камня вокруг каменных кирпичей; над центром — железный блок и сборщик полётов.',
             en: 'Rocket: 8 smooth stone slabs around stone bricks; an iron block and flight assembler sit above the centre.' } },
    { id: 'survival',
      title: { ru: 'Кислород и мобильность', en: 'Oxygen and mobility' },
      why: { ru: 'Подготовьте кислородное оборудование для миров без пригодной атмосферы. Джетпак помогает передвигаться; ему нужны топливо и энергия.',
             en: 'Prepare oxygen equipment for worlds without a breathable atmosphere. A jetpack helps you move around and needs both fuel and energy.' },
      outputs: ['oxygencilinders', 'oxygen_generator', 'germetised_superarmor_helmet', 'germetised_superarmor_chestplate', 'germetised_superarmor_leggings', 'germetised_superarmor_boots', 'jetpack_chestplate'],
      tip: { ru: 'Сначала проверьте на карте, нужны ли выбранному миру герметичная броня и кислородное оборудование.',
             en: 'Check the selected world’s map entry first to see whether sealed armour and oxygen equipment are required.' } },
    { id: 'void',
      title: { ru: 'Переработка пустотной руды', en: 'Process void ore' },
      why: { ru: 'Руда даёт сырые остатки. Переплавьте их в пустотные остатки, затем в осколки; девять осколков складываются в один слиток. Обычный блок остатков оставьте для кирпичей.',
             en: 'Ore yields raw debris. Smelt it into void debris, then shards; craft nine shards into one ingot. Keep ordinary debris blocks for bricks.' },
      outputs: ['rawvoiddebris', 'voiddebris', 'voidshard', 'voidremnantsingot', 'voidbricksblock'],
      tip: { ru: 'Рудный блок также может дать сырые остатки напрямую. Из четырёх обычных блоков получается четыре кирпичных блока. В сборщике кнопка I выбирает «Ближний режим» с обычным топливом, а II — «Дальний режим» с пустотным слитком. Перед сменой режима извлеките всё топливо и уберите его из входного слота. В дальнем режиме левая шкала обычного топлива серая, справа появляется отдельная шкала килотоплива; астрий по-прежнему нужен для энергии. Новый полный слиток даёт 250 кт и один огненный порошок на выходе. Возвращённое топливо сохраняет свой точный объём и повторно порошка не даёт. Расход — 1 кт за световой год фактического расстояния; полёты целиком внутри Солнечной системы на килотопливе запрещены. До вылета проверьте на карте стоимость и запас на обратный путь.',
             en: 'The ore block can also drop raw debris directly. Four ordinary blocks craft into four brick blocks. In the assembler, button I selects Short-range mode with ordinary fuel; II selects Long-range mode with a Void Remnants ingot. Withdraw all stored fuel and remove it from the input slot before switching modes. Long-range mode greys out the ordinary fuel gauge on the left and adds a separate kilofuel gauge on the right; Astrium is still required for energy. A fresh full ingot supplies 250 kt and one blaze powder in the output slot. Recovered fuel retains its exact amount and produces no additional powder. Consumption is 1 kt per light-year of true distance; kilofuel cannot be used for flights wholly within the Solar system. Check the cost on the map before departure, allowing for the return trip.' } }
  ];
  const equipment = /(?:pickaxe|axe|shovel|hoe|sword|helmet|chestplate|leggings|boots|fuel)/;
  function preferredIndex(recipes, indices) {
    return indices.find(index => !recipes[index].conditions?.length && recipes[index].type.startsWith('crafting_'))
      ?? indices.find(index => !recipes[index].conditions?.length) ?? indices[0];
  }
  function recommended(data) {
    const byOutput = new Map();
    data.recipes.forEach((recipe, index) => {
      const list = byOutput.get(recipe.result.id) || [];
      list.push(index); byOutput.set(recipe.result.id, list);
    });
    return routes.map(route => {
      const outputs = route.outputs.map(id => MOD + id);
      if (route.id === 'void') {
        for (const recipe of data.recipes) {
          if (recipe.result.id.startsWith(MOD) && equipment.test(recipe.result.id) &&
              JSON.stringify(recipe).includes(MOD + 'voidremnantsingot') && !outputs.includes(recipe.result.id)) outputs.push(recipe.result.id);
        }
      }
      return Object.assign({}, route, { entries: outputs.filter(id => byOutput.has(id)).map(id => {
        const alternatives = byOutput.get(id);
        const preferred = preferredIndex(data.recipes, alternatives);
        return { id, index: preferred, alternatives: alternatives.length };
      }) });
    }).filter(route => route.entries.length);
  }
  function priority(recipe) {
    const result = recipe.result.id;
    const rank = routes.flatMap(route => route.outputs).indexOf(result.replace(MOD, ''));
    if (rank >= 0) return rank;
    if (result.includes('void') || equipment.test(result)) return 30;
    if (result.includes('steel') || result.includes('iron')) return 40;
    return 100;
  }
  function ingredients(recipe) {
    const counts = new Map();
    const cells = recipe.input ? [recipe.input] : recipe.ingredients || recipe.grid.flat();
    for (const id of cells) if (id) counts.set(id, (counts.get(id) || 0) + 1);
    return [...counts.entries()];
  }
  function matches(recipe, data, query) {
    const fold = value => String(value).normalize('NFKC').toLocaleLowerCase();
    const q = fold(query).trim();
    if (!q) return true;
    return [recipe.result.id, ...ingredients(recipe).map(row => row[0])].some(id => {
      const item = data.items[id] || {};
      return [id, item.name, ...Object.values(item.names || {}), ...Object.values(item.localizedNames || {})]
        .some(value => value && fold(value).includes(q));
    });
  }
  root.EUCraftGuide = { recommended, priority, ingredients, matches, preferredIndex };
})(typeof window === 'undefined' ? globalThis : window);
