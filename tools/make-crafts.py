"""Export current MOD recipes and RU/EN names offline; retain ingredient tags and alternatives.

python tools/make-crafts.py --mod-root ../enchanted_universe
Optional recipe/lang overlays and model-icon manifest allow reviewed staged integration.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path, PurePosixPath
import zipfile

SUPPORTED = {'crafting_shaped', 'crafting_shapeless', 'smelting', 'blasting', 'smoking',
             'campfire_cooking', 'stonecutting', 'smithing_transform'}
SINGLE = {'smelting', 'blasting', 'smoking', 'campfire_cooking', 'stonecutting'}
STATION = {'crafting_shaped': 'crafting', 'crafting_shapeless': 'crafting',
           'smelting': 'furnace', 'blasting': 'blast_furnace', 'smoking': 'smoker',
           'campfire_cooking': 'campfire', 'stonecutting': 'stonecutter', 'smithing_transform': 'smithing'}
TAG_NAMES = {'c:ingots/steel': {'ru': 'Любой слиток стали', 'en': 'Any steel ingot'}}
TASK150_MANIFEST_SHA = '974691D0FD68C832E6B095144608F5E67B1F8CB169DA710CFD13C0CEA92F296C'
TASK150_OVERLAY_SHA = 'B82EC0F671AE14E1014D9D8322BFA93B73AC26AE7015D238EB35778A128B50D5'
VOID_NAMES_SHA = 'C8191D080DCEAE240C75B0884F05D70062A0B8B4A370F7090A4235601CAC3097'


def load(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def jsdata(path):
    text = path.read_text(encoding='utf-8-sig')
    return json.loads(text.split('=', 1)[1].strip().rstrip(';'))


def build(mod, web, recipe_overlay=None, recipe_manifest=None, language_overlay=None, icon_manifest=None, icon_root=None, names_manifest=None):
    """No network, writes or imports of the old gallery's downloader."""
    base_paths = {p.name: p for p in sorted((mod/'src/main/resources/data/enchanted_universe/recipe').glob('*.json'))}
    paths = dict(base_paths)
    recipe_manifest_hash = None
    recipe_overlay_hash = None
    if recipe_overlay:
        recipe_overlay = Path(recipe_overlay)
        if not recipe_manifest:
            raise ValueError('--recipe-manifest is required with the frozen Task150 overlay')
        recipe_manifest = Path(recipe_manifest)
        recipe_manifest_hash = hashlib.sha256(recipe_manifest.read_bytes()).hexdigest().upper()
        if recipe_manifest_hash != TASK150_MANIFEST_SHA:
            raise ValueError('Frozen Task150 manifest hash differs')
        manifest = load(recipe_manifest)
        if manifest.get('schema') != 'eu.task150.handoff.v1' or manifest.get('status') != 'STAGED_VALIDATED_READY_FOR_LEAD_INTEGRATION':
            raise ValueError('Task150 recipe overlay is not final/validated')
        pins = manifest.get('recipePins', [])
        listed = {PurePosixPath(row['path']).name: row['sha256'] for row in pins}
        actual_paths = sorted(recipe_overlay.glob('*.json'))
        if len(pins) != 125 or len(actual_paths) != 125 or set(listed) != {p.name for p in actual_paths}:
            raise ValueError('Frozen Task150 overlay is incomplete, extra, or changed shape')
        for path in actual_paths:
            actual_hash = hashlib.sha256(path.read_bytes()).hexdigest().upper()
            if actual_hash != listed[path.name]:
                raise ValueError('Task150 recipe pin mismatch: '+path.name)
        aggregate = hashlib.sha256(json.dumps(pins, sort_keys=True, separators=(',', ':')).encode('utf-8')).hexdigest().upper()
        if aggregate != manifest.get('recipeOverlaySHA256') or aggregate != TASK150_OVERLAY_SHA:
            raise ValueError('Task150 aggregate recipe overlay hash mismatch')
        recipe_overlay_hash = aggregate
        if set(base_paths) != set(listed):
            raise ValueError('Current MOD recipe IDs differ from the frozen 125-recipe overlay')
        paths.update({p.name: p for p in actual_paths})
        recipe_manifest_hash = hashlib.sha256(recipe_manifest.read_bytes()).hexdigest().upper()
    tables = {}
    for lang, code in [('ru', 'ru_ru'), ('en', 'en_us')]:
        tables[lang] = load(mod/f'src/main/resources/assets/enchanted_universe/lang/{code}.json')
        if language_overlay and (language_overlay/f'{code}.json').is_file():
            tables[lang].update(load(language_overlay/f'{code}.json'))
    cached = jsdata(mod/'tools/craft-gallery/data.js')['items']
    existing = jsdata(web/'crafts-data.js')['items']
    vanilla = {}
    for lang, code in [('ru', 'ru_ru'), ('en', 'en_gb')]:
        cache = mod/f'tools/craft-gallery/.cache/vanilla-{code}.json'
        vanilla[lang] = load(cache) if cache.is_file() else {}
    items = {}; used = set(); alternatives = {}; recipes = []; inputs = []

    def ingredient(value):
        if isinstance(value, dict):
            value = value.get('item') or ('#'+value['tag'] if 'tag' in value else None)
        if isinstance(value, list):
            choices = [ingredient(v) for v in value]
            if not choices: raise ValueError('Empty ingredient alternatives')
            key = 'any:'+hashlib.sha256(json.dumps(choices).encode()).hexdigest()[:16]
            alternatives[key] = choices
            used.update(choices)
            value = key
        if not isinstance(value, str) or not value:
            raise ValueError('Invalid ingredient: '+repr(value))
        if not value.startswith(('#', 'any:')) and ':' not in value: value = 'minecraft:'+value
        used.add(value)
        return value

    for filename, path in sorted(paths.items()):
        raw = path.read_bytes(); d = json.loads(raw); kind = d['type'].removeprefix('minecraft:')
        if kind not in SUPPORTED: raise ValueError('Unsupported recipe; do not drop: '+filename+' / '+kind)
        category = 'stonecutter' if kind == 'stonecutting' else d.get('category', 'misc')
        if category not in {'building', 'redstone', 'equipment', 'misc', 'stonecutter'}:
            raise ValueError('Unknown recipe-book category: '+filename+' / '+str(category))
        if recipe_overlay and kind != 'stonecutting' and 'category' not in d:
            raise ValueError('Frozen Task150 overlay omitted a recipe-book category: '+filename)
        grid = [[None]*3 for _ in range(3)]
        entry = {'id': filename.removesuffix('.json'), 'type': kind, 'station': STATION[kind],
                 'bookCategory': category, 'grid': grid}
        if d.get('neoforge:conditions'):
            entry['conditions'] = d['neoforge:conditions']
            entry['requiresMods'] = sorted({condition['modid'] for condition in entry['conditions']
                                            if condition.get('type') == 'neoforge:mod_loaded'})
        if kind == 'crafting_shaped':
            pattern = d['pattern']
            if not 1 <= len(pattern) <= 3 or any(not 1 <= len(row) <= 3 for row in pattern):
                raise ValueError('Invalid crafting grid: '+filename)
            entry['pattern'] = pattern
            for y, row in enumerate(pattern):
                for x, symbol in enumerate(row):
                    if symbol != ' ': grid[y][x] = ingredient(d['key'][symbol])
        elif kind == 'crafting_shapeless':
            flat = [ingredient(v) for v in d['ingredients']]
            if not 1 <= len(flat) <= 9: raise ValueError('Invalid shapeless count: '+filename)
            for i, value in enumerate(flat): grid[i//3][i%3] = value
        elif kind in SINGLE:
            entry['input'] = ingredient(d['ingredient'])
            for source, field in [('cookingtime', 'cookingTime'), ('experience', 'experience')]:
                if source in d: entry[field] = d[source]
        else:
            entry['ingredients'] = [ingredient(d[k]) for k in ('template', 'base', 'addition')]
        result = d['result']
        entry['result'] = {'id': ingredient(result['id'] if isinstance(result, dict) else result),
                           'count': result.get('count', 1) if isinstance(result, dict) else d.get('count', 1)}
        if entry['result']['count'] < 1: raise ValueError('Invalid result count: '+filename)
        recipes.append(entry)
        inputs.append({'file': str(path), 'sha256': hashlib.sha256(raw).hexdigest().upper()})

    def name(item, lang):
        ns, key = item.split(':', 1)
        table = vanilla[lang] if ns == 'minecraft' else tables[lang]
        for prefix in ('item', 'block'):
            value = table.get(f'{prefix}.{ns}.{key}')
            if value: return value
        old = cached.get(item, {})
        old_names = old.get('names', {})
        return old_names.get('ru_ru' if lang == 'ru' else 'en_gb') or existing.get(item, {}).get('name') or key.replace('_', ' ')

    def fallback(item):
        old = existing.get(item, {}).get('icon') or cached.get(item, {}).get('icon')
        if old: return old
        ns, key = item.split(':', 1)
        if ns != 'enchanted_universe': return ''
        model = mod/f'src/main/resources/assets/{ns}/models/item/{key}.json'
        if model.is_file():
            layer = load(model).get('textures', {}).get('layer0')
            if layer and not layer.startswith('#'):
                namespace, _, path = layer.partition(':')
                if not _: namespace, path = ns, namespace
                texture = mod/f'src/main/resources/assets/{namespace}/textures/{path}.png'
                if texture.is_file(): return 'data:image/png;base64,'+base64.b64encode(texture.read_bytes()).decode()
        return ''  # Model-icon exporter may supply an actual model render later.

    for item in sorted(used):
        if item.startswith(('any:', '#')): continue
        items[item] = {'icon': fallback(item), 'names': {lang: name(item, lang) for lang in ('ru', 'en')}}

    locale_payload = None
    if names_manifest:
        if hashlib.sha256(Path(names_manifest).read_bytes()).hexdigest().upper() != VOID_NAMES_SHA:
            raise ValueError('Frozen all-19 Void names hash differs')
        locale_payload = load(names_manifest)
        if locale_payload.get('schemaVersion') != 1 or locale_payload.get('namespace') != 'enchanted_universe':
            raise ValueError('Wrong authoritative localized-name payload')
        locales = locale_payload.get('localeOrder', [])
        if len(locales) != 19 or len(set(locales)) != 19:
            raise ValueError('Expected the 19 authoritative MOD locales')
        for row in locale_payload.get('items', []):
            item = row['id']; names = row.get('names', {})
            if item not in items or set(names) != set(locales):
                raise ValueError('Localized item missing from recipe use or locale set differs: '+item)
            if not all(isinstance(value, str) and value for value in names.values()):
                raise ValueError('Empty localized item name: '+item)
            items[item]['names'] = dict(ru=names['ru_ru'], en=names['en_us'])
            items[item]['localizedNames'] = names
            items[item]['voidRole'] = row.get('role')
            items[item]['voidKind'] = row.get('kind')
        expected_void = {f'enchanted_universe:{name}' for name in (
            'voiddebrisblock', 'voidoredebrisblock', 'rawvoiddebris', 'voiddebris',
            'voidshard', 'voidremnantsingot', 'voidbricksblock')}
        if not expected_void.issubset({row['id'] for row in locale_payload.get('items', [])}):
            raise ValueError('Authoritative Void item-name payload is incomplete')

    for key, choices in alternatives.items():
        items[key] = {'icon': items.get(choices[0], {}).get('icon', ''), 'options': choices,
                      'names': {lang: ' / '.join(items.get(c, {}).get('names', {}).get(lang, c) for c in choices) for lang in ('ru', 'en')}}
    for key in sorted(used):
        if not key.startswith('#'): continue
        tag = key[1:]; ns, path = tag.split(':', 1); tagfile = mod/f'src/main/resources/data/{ns}/tags/item/{path}.json'
        values = load(tagfile).get('values', []) if tagfile.is_file() else []
        values = [v.get('id') if isinstance(v, dict) else v for v in values]
        names = TAG_NAMES.get(tag, {'ru': 'Любой предмет: '+path.replace('_', ' '), 'en': 'Any item: '+path.replace('_', ' ')})
        example = next((v for v in values if v and not v.startswith('#')), None)
        if tag == 'c:ingots/steel': example = 'enchanted_universe:steelingot'
        items[key] = {'icon': fallback(example) if example else '', 'names': names, 'tag': tag, 'example': example}

    icon_counts = {}
    icon_sources = {}
    if icon_manifest:
        manifest = load(icon_manifest)
        if manifest.get('schema') != 'eu.craft-model-icons.v1':
            raise ValueError('Wrong static model-icon manifest schema')
        model_icons = manifest.get('modelIcons', {})
        custom_ids = {item for item in used if item.startswith('enchanted_universe:')}
        custom_ids.update(info['example'] for info in items.values()
                          if isinstance(info.get('example'), str) and info['example'].startswith('enchanted_universe:'))
        missing = sorted(custom_ids - set(model_icons))
        if missing:
            raise ValueError('Custom recipe items lack explicit icon classification: '+', '.join(missing))
        if not icon_root:
            raise ValueError('--icon-root is required with a static model-icon manifest')
        icon_root = Path(icon_root).resolve()
        classified_ids = custom_ids | {item for item in used if item in model_icons}
        for item in sorted(classified_ids):
            info = model_icons[item]; status = info.get('status')
            if status not in {'rendered-model', 'flat-item', 'unsupported-model'}:
                raise ValueError('Unclassified custom recipe item icon: '+item)
            if status == 'rendered-model':
                src = info.get('src', '')
                relative = PurePosixPath(src)
                if relative.is_absolute() or '..' in relative.parts or not src.startswith('assets/model-icons/'):
                    raise ValueError('Unsafe/non-website-relative rendered icon path: '+item+' '+src)
                image = (icon_root / Path(*relative.parts)).resolve()
                if icon_root not in image.parents or not image.is_file():
                    raise ValueError('Missing rendered-model PNG: '+item+' '+str(image))
                image_bytes = image.read_bytes()
                image_hash = hashlib.sha256(image_bytes).hexdigest().upper()
                if image_hash != str(info.get('sha256', '')).upper():
                    raise ValueError('Rendered-model PNG hash differs from manifest: '+item)
                if not image_bytes.startswith(bytes.fromhex('89504e470d0a1a0a')):
                    raise ValueError('Rendered-model asset is not a PNG: '+item+' '+str(image))
                if not isinstance(info.get('model'), str) or not info['model'] or not isinstance(info.get('render'), dict):
                    raise ValueError('Rendered-model icon lacks exact model/render provenance: '+item)
                items[item]['fallbackIcon'] = items[item]['icon']
                items[item]['icon'] = src
                items[item]['iconStatus'] = status
                items[item]['iconModel'] = info['model']
                items[item]['iconRender'] = info['render']
                icon_sources[item] = {'src': src, 'path': str(image), 'sha256': hashlib.sha256(image_bytes).hexdigest().upper()}
            else:
                if info.get('src'):
                    raise ValueError('Flat/unsupported icon records must not advertise a misleading model PNG: '+item)
                items[item]['iconStatus'] = status
                if status == 'flat-item':
                    if not items[item]['icon']:
                        raise ValueError('Flat item classification has no usable sprite fallback: '+item)
                    if info.get('reason'):
                        items[item]['iconReason'] = info['reason']
                else:
                    if not info.get('reason'):
                        raise ValueError('Unsupported model must have an explicit reason: '+item)
                    items[item]['iconReason'] = info['reason']
                    items[item]['icon'] = ''
            icon_counts[status] = icon_counts.get(status, 0) + 1
        for item, info in items.items():
            example = info.get('example')
            if example in model_icons:
                model_info = model_icons[example]
                if model_info.get('status') == 'rendered-model':
                    info['icon'] = model_info['src']
                    info['iconStatus'] = 'rendered-model'
                    info['iconModel'] = model_info.get('model')
                elif model_info.get('status') == 'unsupported-model':
                    info['icon'] = ''
                    info['iconStatus'] = 'unsupported-model'
                    info['iconReason'] = model_info.get('reason')

    if recipe_overlay and len(recipes) != 125:
        raise ValueError('Expected the frozen Task150 125-recipe overlay; got '+str(len(recipes)))
    payload = {'schema': 2, 'items': items, 'recipes': recipes}
    receipt = {'recipes': len(recipes), 'items': len(items), 'recipeInputs': inputs,
               'recipeManifest': str(recipe_manifest) if recipe_manifest else None,
               'recipeManifestSHA256': recipe_manifest_hash,
               'recipeOverlaySHA256': recipe_overlay_hash,
               'namesSHA256': {lang: hashlib.sha256(json.dumps(tables[lang], sort_keys=True, ensure_ascii=False).encode()).hexdigest().upper() for lang in tables},
               'namesManifest': str(names_manifest) if names_manifest else None,
               'namesManifestSHA256': hashlib.sha256(Path(names_manifest).read_bytes()).hexdigest().upper() if names_manifest else None,
               'modelIcons': str(icon_manifest) if icon_manifest else None,
               'modelIconManifestSHA256': hashlib.sha256(Path(icon_manifest).read_bytes()).hexdigest().upper() if icon_manifest else None,
               'modelIconStatusCounts': icon_counts, 'renderedIconPins': icon_sources,
               'missingIcons': [k for k,v in items.items() if not v['icon']]}
    return payload, receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mod-root', type=Path, default=Path('C:/MCreatorWorkspaces/enchanted_universe'))
    parser.add_argument('--web-root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--output', type=Path)
    parser.add_argument('--recipe-overlay', type=Path); parser.add_argument('--recipe-manifest', type=Path)
    parser.add_argument('--language-overlay', type=Path)
    parser.add_argument('--names-manifest', type=Path); parser.add_argument('--icon-manifest', type=Path); parser.add_argument('--icon-root', type=Path)
    parser.add_argument('--receipt', type=Path)
    args = parser.parse_args()
    payload, receipt = build(args.mod_root, args.web_root, recipe_overlay=args.recipe_overlay,
                            recipe_manifest=args.recipe_manifest, language_overlay=args.language_overlay,
                            icon_manifest=args.icon_manifest, icon_root=args.icon_root,
                            names_manifest=args.names_manifest)
    out = args.output or args.web_root/'crafts-data.js'
    out.write_text('window.EU_CRAFTS = '+json.dumps(payload, ensure_ascii=False, separators=(',', ':'))+';\n', encoding='utf-8', newline='\n')
    if args.receipt: args.receipt.write_text(json.dumps(receipt, indent=2)+'\n', encoding='utf-8')
    print(json.dumps({k: v for k,v in receipt.items() if k != 'recipeInputs'}, ensure_ascii=True))

if __name__ == '__main__': main()
