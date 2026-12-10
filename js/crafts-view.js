/* Recipe page UI. Data stays complete; pagination limits DOM work only. */
(function () {
  'use strict';
  const DATA = window.EU_CRAFTS || { items: {}, recipes: [] };
  const GUIDE = window.EUCraftGuide;
  const SORT = window.EUCraftSorting;
  const CATEGORIES = window.EUCraftCategories.create(DATA, GUIDE, window.EU_CRAFT_META);
  const localState = SORT.createStore(() => window.localStorage);
  const countedActions = new WeakSet();
  const $ = id => document.getElementById(id);
  const COPY = {
    ru: { title: 'Рецепты — Enchanted Universe', heading: 'Рецепты', back: '← на карту', rec: 'Рекомендации',
      intro: 'Начните с материалов, полётного оборудования и кислорода. Ниже доступен полный каталог, включая все варианты дерева.',
      all: 'Все рецепты', jump: 'Открыть полный каталог ↓', search: 'Поиск по результату или ингредиенту…', station: 'Способ изготовления',
      any: 'Все способы', category: 'Подборка', every: 'Все рецепты', bookCategory: 'Рубрика книги рецептов', book_all: 'Все рубрики', food: 'Еда', blocks: 'Блоки', building: 'Строительство', redstone: 'Механизмы', equipment: 'Снаряжение', misc: 'Прочее', stonecutter: 'Камнерез', materials: 'Материалы', travel: 'Космический полёт', survival: 'Кислород и мобильность', void: 'Переработка пустотной руды',
      shown: 'Показано {n} из {matches} найденных · {total} в каталоге', more: 'Показать ещё', empty: 'Ничего не нашлось.', count: 'Результат: {n} шт.',
      crafting: 'Верстак', furnace: 'Печь', blast_furnace: 'Плавильная печь', smoker: 'Коптильня', campfire: 'Костёр', stonecutter: 'Камнерез', smithing: 'Кузнечный стол',
      shapeless: 'Ингредиенты можно разместить в любом порядке.', pattern: 'Разместите ингредиенты по схеме.', single: 'Обработайте один ингредиент в указанном блоке.',
      time: 'Время: {n} с', xp: 'Опыт: {n}', requires: 'Требуется мод: {mods}', close: 'Закрыть', ingredients: 'Ингредиенты', variants: 'Способы изготовления результата',
      tag: 'Подходит любой предмет этой группы.', alternatives: 'Подходит один из вариантов.', noRecipe: 'Готовится или добывается вне этого каталога.',
      description: 'Полезные подборки и полный каталог рецептов Enchanted Universe: материалы, космические полёты, кислород и инструменты.',
      countRecipes: '{n} способа изготовления', selectLanguage: 'Switch to English',
      sort: 'Порядок', recommended: 'Рекомендованные', 'name-asc': 'Название: А → Я', 'name-desc': 'Название: Я → А',
      type: 'По способу и типу', 'popular-local': 'Популярные у вас', crafting_shaped: 'По схеме', crafting_shapeless: 'Без схемы',
      localHelp: '«Популярные у вас» — по вашим открытиям отдельных рецептов на этом устройстве. Общая статистика не используется.',
      achievements: 'Достижения', collection: 'Категория', allCollections: 'Все категории',
      editorialHelp: '«Популярное» — редакционная подборка полезных рецептов для освоения космоса. «Популярные у вас» в порядке сортировки учитывают только ваши открытия на этом устройстве.',
      focused: 'Рецепты для: {item}', clearFocus: 'Показать все результаты',
      sessionOnly: 'Сохранение недоступно: выбранный порядок и открытия запоминаются только до закрытия страницы.' },
    en: { title: 'Recipes — Enchanted Universe', heading: 'Recipes', back: '← back to the map', rec: 'Recommendations',
      intro: 'Start with materials, flight equipment and oxygen. The full catalogue below also includes every wood variant.',
      all: 'All recipes', jump: 'Open the full catalogue ↓', search: 'Search results or ingredients…', station: 'Crafting method',
      any: 'All methods', category: 'Guide', every: 'All recipes', bookCategory: 'Recipe-book category', book_all: 'All categories', food: 'Food', blocks: 'Blocks', building: 'Building', redstone: 'Mechanisms', equipment: 'Equipment', misc: 'Other', stonecutter: 'Stonecutter', materials: 'Materials', travel: 'Space travel', survival: 'Oxygen and mobility', void: 'Process void ore',
      shown: 'Showing {n} of {matches} matches · {total} in catalogue', more: 'Show more', empty: 'No matching recipes.', count: 'Result: {n}',
      crafting: 'Crafting table', furnace: 'Furnace', blast_furnace: 'Blast furnace', smoker: 'Smoker', campfire: 'Campfire', stonecutter: 'Stonecutter', smithing: 'Smithing table',
      shapeless: 'Ingredients can be placed in any order.', pattern: 'Arrange ingredients as shown.', single: 'Process one ingredient in the indicated station.',
      time: 'Time: {n} s', xp: 'Experience: {n}', requires: 'Requires mod: {mods}', close: 'Close', ingredients: 'Ingredients', variants: 'Ways to craft this result',
      tag: 'Any item from this group is accepted.', alternatives: 'Any one of these alternatives is accepted.', noRecipe: 'Obtained or crafted outside this catalogue.',
      description: 'Useful guides and the complete Enchanted Universe recipe catalogue: materials, space travel, oxygen and tools.',
      countRecipes: '{n} crafting methods', selectLanguage: 'Переключить на русский',
      sort: 'Order', recommended: 'Recommended', 'name-asc': 'Name: A → Z', 'name-desc': 'Name: Z → A',
      type: 'Crafting method and type', 'popular-local': 'Popular on this device', crafting_shaped: 'Shaped', crafting_shapeless: 'Shapeless',
      localHelp: 'Popular on this device uses your opens of individual recipes on this device. It does not use global statistics.',
      achievements: 'Advancements', collection: 'Category', allCollections: 'All categories',
      editorialHelp: 'Popular is an editorial selection of useful space progression recipes. The separate Popular on this device order uses only your own recipe opens on this device.',
      focused: 'Recipes for: {item}', clearFocus: 'Show all results',
      sessionOnly: 'Storage is unavailable: the selected order and opens are remembered only until this page closes.' }
  };
  let language = 'ru', limit = 48, opened = -1, returnFocus;
  const deepLink = new URLSearchParams(window.location?.search || '').get('item');
  let focusedOutput = deepLink && DATA.recipes.some(recipe => recipe.result.id === deepLink) ? deepLink : null;
  const esc = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const t = (key, vars) => Object.entries(vars || {}).reduce((s, [k,v]) => s.replaceAll('{'+k+'}', v), COPY[language][key] || key);
  const num = value => Number(value).toLocaleString(language === 'ru' ? 'ru-RU' : 'en-US');
  const name = id => { const item = DATA.items[id] || {}; return item.names?.[language] || item.name || id.split(':').pop().replaceAll('_', ' '); };
  const itemId = id => DATA.items[id]?.example || id;
  const requires = recipe => recipe.requiresMods?.length ? t('requires', { mods: recipe.requiresMods.join(', ') }) : '';
  const icon = (id, cls) => {
    const src = DATA.items[id]?.icon;
    return '<span class="item-art '+(cls || '')+'" aria-hidden="true">'+(src ? '<img src="'+esc(src)+'" alt="" loading="lazy">' : '<span class="item-art__missing">◇</span>')+'</span>';
  };
  const entries = DATA.recipes.map((recipe, index) => ({ recipe, index }));
  const byOutput = new Map();
  entries.forEach(entry => { const id = entry.recipe.result.id; const list = byOutput.get(id) || []; list.push(entry); byOutput.set(id, list); });
  const groups = GUIDE.recommended(DATA);

  function cells(recipe) {
    if (recipe.input) return Array.from({ length: 9 }, (_, i) => i === 4 ? recipe.input : null);
    if (recipe.ingredients) return Array.from({ length: 9 }, (_, i) => i >= 3 && i < 6 ? recipe.ingredients[i-3] : null);
    if (recipe.pattern?.length) {
      const height = recipe.pattern.length, width = Math.max(...recipe.pattern.map(row => row.length));
      const offsetX = Math.floor((3-width)/2), offsetY = Math.floor((3-height)/2);
      return Array.from({ length: 9 }, (_, i) => {
        const x = i % 3 - offsetX, y = Math.floor(i/3) - offsetY;
        return x >= 0 && x < width && y >= 0 && y < height ? recipe.grid[y][x] : null;
      });
    }
    return recipe.grid.flat();
  }
  function slot(id) { return '<span class="slot"'+(id ? ' title="'+esc(name(id))+'"' : '')+'>'+ (id ? icon(id) : '') + '</span>'; }
  function recipeCard(entry) {
    const r = entry.recipe;
    return '<button class="card" type="button" data-recipe="'+entry.index+'" aria-label="'+esc(name(r.result.id)+', '+t(r.station))+'">'+
      '<span class="card__top">'+icon(r.result.id, 'card__icon')+'<span class="card__name">'+esc(name(r.result.id))+'</span>'+
      (r.result.count > 1 ? '<span class="card__count">×'+r.result.count+'</span>' : '')+'</span>'+
      '<span class="mini" aria-hidden="true">'+cells(r).map(slot).join('')+'</span><span class="card__station">'+esc(t(r.station))+'</span>'+
      (requires(r) ? '<span class="card__station">'+esc(requires(r))+'</span>' : '')+'</button>';
  }
  function renderRecommendations() {
    $('recommendations').innerHTML = groups.map(group => '<section class="route" aria-labelledby="route-'+group.id+'">'+
      '<h3 id="route-'+group.id+'">'+esc(group.title[language])+'</h3><p>'+esc(group.why[language])+'</p><div class="route__items">'+
      group.entries.map(entry => '<button class="route__item" type="button" data-recipe="'+entry.index+'">'+icon(entry.id)+'<span>'+esc(name(entry.id))+'</span></button>').join('')+
      '</div><p class="route__tip">'+esc(group.tip[language])+'</p></section>').join('');
  }
  function catalogList() {
    const category = $('category').value;
    const outputs = groups.find(group => group.id === category)?.entries.map(entry => entry.id) || [];
    const filtered = entries.filter(entry => (!category || outputs.includes(entry.recipe.result.id)) &&
      (!focusedOutput || entry.recipe.result.id === focusedOutput) && CATEGORIES.matches(entry.recipe, $('collection').value) &&
      (!$('station').value || entry.recipe.station === $('station').value) &&
      (!$('bookCategory').value || entry.recipe.bookCategory === $('bookCategory').value) &&
      GUIDE.matches(entry.recipe, DATA, $('search').value));
    return SORT.sortEntries(filtered, { mode: localState.sort(), language, name,
      typeName: recipe => t(recipe.station) + (recipe.type.startsWith('crafting_') ? ' · ' + t(recipe.type) : ''),
      priority: CATEGORIES.priority, count: localState.count });
  }
  function renderCatalog() {
    const list = catalogList(), shown = Math.min(limit, list.length);
    $('grid').innerHTML = list.slice(0, shown).map(recipeCard).join('');
    $('counter').textContent = t('shown', { n: num(shown), matches: num(list.length), total: num(entries.length) });
    $('empty').hidden = list.length > 0;
    $('more').hidden = list.length <= limit;
    $('more').textContent = t('more');
    $('itemFocus').hidden = !focusedOutput;
    $('focusedName').textContent = focusedOutput ? t('focused', { item: name(focusedOutput) }) : '';
  }
  function fillSelect(id, options, allKey) {
    const select = $(id), value = select.value;
    select.innerHTML = '<option value="">'+esc(t(allKey))+'</option>'+options.map(option => '<option value="'+option+'">'+esc(t(option))+'</option>').join('');
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  function renderLanguage() {
    language = window.EUI18N?.current() || 'ru';
    document.documentElement.lang = language; document.title = t('title');
    document.querySelector('meta[name="description"]').content = t('description');
    for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t(node.dataset.copy);
    $('search').placeholder = t('search'); $('search').setAttribute('aria-label', t('search'));
    $('langBtn').textContent = language.toUpperCase(); $('langBtn').title = t('selectLanguage'); $('langBtn').setAttribute('aria-label', t('selectLanguage'));
    $('close').setAttribute('aria-label', t('close'));
    fillSelect('station', [...new Set(entries.map(entry => entry.recipe.station))], 'any');
    fillSelect('category', groups.map(group => group.id), 'every');
    const collection = $('collection'), selectedCollection = collection.value;
    collection.innerHTML = '<option value="">' + esc(t('allCollections')) + '</option>'
      + CATEGORIES.available().map(def => '<option value="' + def.id + '">' + esc(def[language]) + '</option>').join('');
    if ([...collection.options].some(option => option.value === selectedCollection)) collection.value = selectedCollection;
    fillSelect('bookCategory', [...new Set(entries.map(entry => entry.recipe.bookCategory))], 'book_all');
    $('sort').innerHTML = SORT.MODES.map(mode => '<option value="'+mode+'">'+esc(t(mode))+'</option>').join('');
    $('sort').value = localState.sort();
    updateLocalHelp();
    renderRecommendations(); renderCatalog();
    if (opened >= 0) renderModal();
  }
  function updateLocalHelp() {
    $('sortHelp').textContent = t('localHelp');
    $('storageNote').textContent = localState.persistent() ? '' : t('sessionOnly');
    $('storageNote').hidden = localState.persistent();
  }
  function renderModal() {
    const recipe = DATA.recipes[opened], result = recipe.result;
    $('sheetArt').innerHTML = icon(result.id, 'sheet__icon');
    $('sheetTitle').textContent = name(result.id); $('sheetSub').textContent = t('count', { n: num(result.count) });
    $('sheetGrid').innerHTML = cells(recipe).map(slot).join('');
    $('sheetStation').textContent = t(recipe.station);
    const note = recipe.type === 'crafting_shapeless' ? 'shapeless' : recipe.input ? 'single' : 'pattern';
    $('sheetNote').textContent = t(note);
    $('sheetProcessing').textContent = [recipe.cookingTime !== undefined ? t('time', { n: num(recipe.cookingTime/20) }) : '',
      recipe.experience !== undefined ? t('xp', { n: num(recipe.experience) }) : '', requires(recipe)].filter(Boolean).join(' · ');
    $('sheetIng').innerHTML = GUIDE.ingredients(recipe).map(([id,n]) => {
      const item = DATA.items[id] || {}, candidates = byOutput.get(itemId(id));
      const selected = candidates ? GUIDE.preferredIndex(DATA.recipes, candidates.map(entry => entry.index)) : null;
      const text = '<span>'+esc(name(id))+'</span><span class="n">×'+num(n)+'</span>';
      return '<li>'+icon(id)+(candidates ? '<button type="button" class="ingredient-link" data-recipe="'+selected+'">'+text+'</button>' : text)+
        (item.tag || item.options ? '<span class="ingredient-note">'+esc(t(item.tag ? 'tag' : 'alternatives'))+'</span>' : '')+'</li>';
    }).join('');
    $('sheetVariants').innerHTML = (byOutput.get(result.id) || []).map(entry => '<button type="button" data-recipe="'+entry.index+'" aria-pressed="'+(entry.index === opened)+'">'+esc(t(entry.recipe.station))+
      (entry.recipe.cookingTime !== undefined ? ' · '+t('time', { n: num(entry.recipe.cookingTime/20) }) : '')+
      (requires(entry.recipe) ? ' · '+esc(requires(entry.recipe)) : '')+' · ×'+entry.recipe.result.count+'</button>').join('');
  }
  function open(index) {
    if (!Number.isInteger(index) || index < 0 || !DATA.recipes[index]) return;
    if ($('modal').hidden && !returnFocus?.dataset?.recipe) returnFocus = document.activeElement;
    opened = index; renderModal(); $('modal').hidden = false; document.querySelector('.wrap').inert = true; $('close').focus();
  }
  function close() {
    $('modal').hidden = true; document.querySelector('.wrap').inert = false; opened = -1;
    if (returnFocus?.isConnected) returnFocus.focus();
    else {
      const replacement = returnFocus?.dataset?.recipe;
      const target = replacement === undefined ? null : document.querySelector('.wrap [data-recipe="'+replacement+'"]');
      (target || $('sort')).focus();
    }
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-recipe]');
    if (!button) return;
    const index = Number(button.dataset.recipe);
    if (!Number.isInteger(index) || index < 0 || !DATA.recipes[index]) return;
    // Button click covers pointer, touch and native keyboard activation once.
    // Re-rendering, searches, language and synthetic clicks never add opens.
    const wasHidden = $('modal').hidden;
    if (wasHidden) returnFocus = button;
    const newOpen = wasHidden || opened !== index;
    if (event.isTrusted === true && newOpen && !countedActions.has(event)) {
      countedActions.add(event);
      localState.recordOpen(SORT.recipeId(entries[index]));
      if (localState.sort() === 'popular-local') renderCatalog();
      updateLocalHelp();
    }
    open(index);
  });
  $('close').addEventListener('click', close);
  $('modal').addEventListener('click', event => { if (event.target === $('modal')) close(); });
  document.addEventListener('keydown', event => {
    if ($('modal').hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key === 'Tab') {
      const buttons = [...$('modal').querySelectorAll('button')];
      const first = buttons[0], last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  for (const id of ['search', 'station', 'category', 'bookCategory', 'collection']) $(id).addEventListener(id === 'search' ? 'input' : 'change', () => {
    if (id === 'search') focusedOutput = null;
    limit = 48; renderCatalog();
  });
  $('clearFocus').addEventListener('click', () => { focusedOutput = null; limit = 48; renderCatalog(); $('search').focus(); });
  $('sort').addEventListener('change', () => {
    localState.setSort($('sort').value); limit = 48; updateLocalHelp(); renderCatalog();
  });
  $('more').addEventListener('click', () => { limit += 48; renderCatalog(); });
  $('catalogJump').addEventListener('click', () => { $('catalog').open = true; });
  window.addEventListener('eu-lang', renderLanguage);
  window.EUI18N.init();
  renderLanguage();
})();
