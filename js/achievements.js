/* The mod's journey, presented as a reference. No Minecraft progress is stored or inferred. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.EUJourneyPage = api; api.mount(root); }
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const COPY = {
    ru: { title: 'Достижения — Enchanted Universe', heading: 'Достижения', map: 'Карта', crafts: 'Крафты', skip: 'К списку достижений',
      eyebrow: 'ПУТЬ К ЗВЁЗДАМ', intro: 'От первого стального слитка до миров за пределами Солнечной системы. Пройдите по основной ветви или исследуйте её ответвления.',
      scope: 'Это справочник ветки мода. Достижения выдаются в Minecraft; состояние вашего мира здесь не отображается. Связи показывают дерево, а условия могут выполниться раньше родительского узла.',
      journey: 'Ветка освоения космоса', mapHint: 'Выберите узел, чтобы перейти к описанию · схему можно прокручивать', all: 'Все достижения',
      searchLabel: 'Поиск достижений', search: 'Название или описание…', typeLabel: 'Тип', branchLabel: 'Ветка', allTypes: 'Все типы', allBranches: 'Все ветки',
      task: 'Обычные', goal: 'Цели', challenge: 'Испытания', taskOne: 'Обычное', goalOne: 'Цель', challengeOne: 'Испытание',
      main: 'Основной путь', jetpack: 'Джетпак', moonBranch: 'Луна', survival: 'Выживание', empty: 'Достижения с такими условиями не найдены.',
      after: 'Предыдущий узел', next: 'Ветви', start: 'Начало ветки', recipe: 'Открыть связанный крафт →', shown: 'Показано {n} из {total}',
      footerCrafts: 'Подготовьте снаряжение в каталоге крафтов →', nav: 'Разделы сайта', graph: 'Схема достижений с горизонтальной прокруткой',
      description: 'Все 21 достижение Enchanted Universe: условия, настоящие иконки и ветви освоения космоса.' },
    en: { title: 'Advancements — Enchanted Universe', heading: 'Advancements', map: 'Map', crafts: 'Crafts', skip: 'Skip to advancements',
      eyebrow: 'A JOURNEY TO THE STARS', intro: 'From your first steel ingot to worlds beyond the Solar System. Follow the main path or explore its branches.',
      scope: 'A reference to the mod’s journey. Advancements are earned in Minecraft; this page does not display your world’s progress. Links show the display hierarchy; criteria may be completed before the parent node.',
      journey: 'The space exploration journey', mapHint: 'Choose a node to read its description · scroll to explore the diagram', all: 'All advancements',
      searchLabel: 'Search advancements', search: 'Title or description…', typeLabel: 'Type', branchLabel: 'Branch', allTypes: 'All types', allBranches: 'All branches',
      task: 'Tasks', goal: 'Goals', challenge: 'Challenges', taskOne: 'Task', goalOne: 'Goal', challengeOne: 'Challenge',
      main: 'Main path', jetpack: 'Jetpack', moonBranch: 'The Moon', survival: 'Survival', empty: 'No advancements match these filters.',
      after: 'Previous node', next: 'Branches', start: 'Journey begins', recipe: 'Open related recipe →', shown: 'Showing {n} of {total}',
      footerCrafts: 'Prepare your equipment in the craft catalogue →', nav: 'Site sections', graph: 'Scrollable advancement journey diagram',
      description: 'All 21 Enchanted Universe advancements: conditions, authentic icons and the branches of space exploration.' }
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = id => String(id).split('/').pop();
  function hashId(hash) { try { return decodeURIComponent(String(hash || '').slice(1)); } catch (_) { return ''; } }
  const fold = text => String(text).normalize('NFKC').toLocaleLowerCase();
  function arrange(nodes) {
    const byId = new Map(nodes.map(node => [node.id, node]));
    if (byId.size !== nodes.length) throw new Error('Duplicate advancement ID');
    const seen = new Set(), result = [];
    function visit(node, depth) {
      if (seen.has(node.id)) throw new Error('Cyclic or repeated advancement');
      seen.add(node.id);
      const lane = node.row || (node.branch === 'jetpack' ? 2 : node.branch === 'moon' ? 2 : node.branch === 'survival' ? 4 : 3);
      result.push({ node, depth, lane });
      const children = nodes.filter(child => child.parent === node.id);
      const order = { jetpack: 0, moon: 0, telescope: 1, deep_space: 1, dont_starve: 2 };
      children.sort((a, b) => (order[slug(a.id)] ?? 1) - (order[slug(b.id)] ?? 1));
      children.forEach(child => visit(child, depth + 1));
    }
    const roots = nodes.filter(node => !node.parent);
    if (roots.length !== 1) throw new Error('Expected one journey root');
    for (const node of nodes) if (node.parent && !byId.has(node.parent)) throw new Error('Missing advancement parent');
    visit(roots[0], 0);
    if (seen.size !== nodes.length) throw new Error('Disconnected advancement graph');
    return result;
  }
  function matches(node, query, frame, branch) {
    const q = fold(query || '').trim();
    return (!frame || node.frame === frame) && (!branch || node.branch === branch)
      && (!q || [node.id, ...Object.values(node.text).flatMap(text => [text.title, text.description, text.detail || '']),
        ...Object.values(node.condition || {})].some(text => fold(text).includes(q)));
  }
  function graphPaths(layout) {
    const coords = new Map(layout.map(row => [row.node.id, { x: row.depth * 158 + 66, y: (row.lane - 1) * 110 + 45 }]));
    return layout.filter(row => row.node.parent).map(row => {
      const a = coords.get(row.node.parent), b = coords.get(row.node.id);
      const start = a.x + 66, end = b.x - 66, middle = (start + end) / 2;
      return { id: row.node.id, branch: a.y !== b.y, d: `M ${start} ${a.y} C ${middle} ${a.y}, ${middle} ${b.y}, ${end} ${b.y}` };
    });
  }
  function mount(root) {
    const document = root.document, data = root.EU_JOURNEY;
    if (!document || !data) return;
    const nodes = data.nodes, layout = arrange(nodes), byId = new Map(nodes.map(node => [node.id, node]));
    const $ = id => document.getElementById(id);
    let language = root.EUI18N?.current() || 'ru';
    const t = key => COPY[language][key] || key;
    const text = node => node.text[language];
    function art(node) {
      const image = '<img src="' + esc(node.icon.src) + '" alt="" loading="lazy">';
      const rendered = node.icon.item === 'minecraft:stone_bricks'
        ? '<span class="block-cube"><span class="block-face block-front">' + image + '</span><span class="block-face block-side">' + image + '</span><span class="block-face block-top">' + image + '</span></span>'
        : node.icon.crop ? '<span class="atlas-crop">' + image + '</span>' : image;
      return '<span class="icon' + (node.icon.glint ? ' glint' : '') + '" aria-hidden="true">' + rendered + '</span>';
    }
    function jumpLink(id) { return '<a href="#' + esc(slug(id)) + '" data-node="' + esc(id) + '">' + esc(text(byId.get(id)).title) + '</a>'; }
    function card(node) {
      const localized = text(node);
      const expanded = !node.parent && localized.detail && localized.detail !== localized.description;
      const description = localized.description + (expanded ? '\n\n' + localized.detail : '');
      const detail = !expanded && localized.detail && localized.detail !== localized.description ? '<p class="description detail">' + esc(localized.detail) + '</p>' : '';
      const children = nodes.filter(child => child.parent === node.id);
      const relations = (node.parent ? esc(t('after')) + ' ' + jumpLink(node.parent) : esc(t('start')))
        + (children.length ? '<span>· ' + esc(t('next')) + '</span> ' + children.map(child => jumpLink(child.id)).join(' <span>·</span> ') : '');
      return '<li data-id="' + esc(node.id) + '"><article class="achievement ' + node.frame + '" id="' + esc(slug(node.id)) + '" tabindex="-1" aria-labelledby="title-' + esc(slug(node.id)) + '">'
        + '<div class="achievement-head">' + art(node) + '<div><span class="frame-label">' + esc(t(node.frame + 'One')) + '</span><h3 id="title-' + esc(slug(node.id)) + '">' + esc(localized.title) + '</h3></div></div>'
        + '<p class="description">' + esc(description) + '</p>' + detail
        + (node.condition ? '<p class="condition-note">' + esc(node.condition[language]) + '</p>' : '')
        + (node.recipeOutput ? '<a class="craft-link" href="crafts.html?item=' + encodeURIComponent(node.recipeOutput) + '">' + esc(t('recipe')) + '</a>' : '')
        + '<div class="relations">' + relations + '</div></article></li>';
    }
    function renderGraph() {
      const columns = Math.max(...layout.map(row => row.depth)) + 1;
      $('graph').style.setProperty('--columns', columns);
      $('graph').innerHTML = layout.map(row => '<li class="' + row.node.frame + '" data-id="' + esc(row.node.id) + '" style="grid-column:' + (row.depth + 1) + ';grid-row:' + row.lane + '"><a href="#' + esc(slug(row.node.id)) + '" data-node="' + esc(row.node.id) + '">' + art(row.node) + '<span>' + esc(text(row.node).title) + '<span class="frame-small">' + esc(t(row.node.frame + 'One')) + '</span></span></a></li>').join('');
      const lines = $('graphLines');
      lines.setAttribute('viewBox', '0 0 ' + (columns * 158 - 26) + ' 530');
      lines.setAttribute('preserveAspectRatio', 'none');
      lines.innerHTML = graphPaths(layout).map(path => '<path' + (path.branch ? ' class="branch-line"' : '') + ' d="' + path.d + '"/>').join('');
    }
    function filter() {
      const query = $('search').value, frame = $('frame').value, branch = $('branch').value;
      const found = new Set(nodes.filter(node => matches(node, query, frame, branch)).map(node => node.id));
      for (const item of $('achievements').children) item.hidden = !found.has(item.dataset.id);
      for (const item of $('graph').children) item.classList.toggle('dimmed', !found.has(item.dataset.id));
      $('counter').textContent = t('shown').replace('{n}', found.size).replace('{total}', nodes.length);
      $('empty').hidden = found.size !== 0;
    }
    function render() {
      language = root.EUI18N?.current() || 'ru';
      document.documentElement.lang = language; document.title = t('title');
      document.querySelector('meta[name="description"]').content = t('description');
      for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t(node.dataset.copy);
      $('search').placeholder = t('search');
      $('siteNav').setAttribute('aria-label', t('nav'));
      $('graphViewport').setAttribute('aria-label', t('graph'));
      $('langBtn').textContent = language.toUpperCase();
      $('langBtn').setAttribute('aria-label', language === 'ru' ? 'Switch to English' : 'Переключить на русский');
      $('summary').innerHTML = ['task', 'goal', 'challenge'].map(frame => '<span><strong>' + nodes.filter(node => node.frame === frame).length + '</strong>' + esc(t(frame)) + '</span>').join('');
      $('summary').setAttribute('aria-label', t('typeLabel'));
      $('achievements').innerHTML = layout.map(row => card(row.node)).join('');
      renderGraph(); filter();
    }
    function reveal(id, changeHash) {
      if (!byId.has(id)) return;
      $('search').value = ''; $('frame').value = ''; $('branch').value = ''; filter();
      const target = $(slug(id));
      if (changeHash) root.history?.replaceState(null, '', '#' + encodeURIComponent(slug(id)));
      target.scrollIntoView({ block: 'center', behavior: root.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      target.focus({ preventScroll: true });
    }
    document.addEventListener('click', event => {
      const link = event.target.closest('[data-node]');
      if (link) { event.preventDefault(); reveal(link.dataset.node, true); }
    });
    for (const id of ['search', 'frame', 'branch']) $(id).addEventListener(id === 'search' ? 'input' : 'change', filter);
    root.addEventListener('eu-lang', render);
    root.EUI18N?.init(); render();
    const initial = hashId(root.location.hash);
    const start = nodes.find(node => slug(node.id) === initial);
    if (start) reveal(start.id, false);
    root.addEventListener('hashchange', () => {
      const target = nodes.find(node => slug(node.id) === hashId(root.location.hash));
      if (target) reveal(target.id, false);
    });
  }
  return Object.freeze({ arrange, graphPaths, matches, mount, COPY });
});
