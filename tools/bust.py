# -*- coding: utf-8 -*-
"""Keep local JS/CSS URLs on every active root HTML page content-addressed.

Versions are the first 10 SHA256 characters after CRLF -> LF normalization.
The star loader carries a full digest of its raw manifest and sorted WEBP hashes.

    python -B tools/bust.py          # update guarded loader literal, then HTML URLs
    python -B tools/bust.py --check  # read-only; fail on missing/stale versions
    python -B tools/bust.py --adopt  # compatibility alias; default now covers all refs
"""
import argparse
import hashlib
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
LOADER = 'js/star-textures.js'
ASSET_DIR = 'assets/star-textures'
ASSET_LITERAL = re.compile(r"(?m)^  const ASSET_SET_VERSION = '(?P<version>[0-9a-f]{64})'; // eu-star-asset-set(?=\r?$)")
TAG = re.compile(r'<\s*[^\s/>]+')
ATTR = re.compile(r'''([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?''')


def text_version(raw):
    return hashlib.sha256(raw.replace(b'\r\n', b'\n')).hexdigest()[:10]


def star_asset_set(root):
    """Hash raw manifest bytes and unique image names/raw SHA256, in name order."""
    directory = root / ASSET_DIR
    raw = (directory / 'index.json').read_bytes()
    manifest = json.loads(raw)
    if manifest.get('version') != 1 or not isinstance(manifest.get('types'), dict):
        raise ValueError('Unsupported star texture manifest')
    names = set()
    for item in manifest['types'].values():
        for tier in item['tiers']:
            name = tier['file']
            if not re.fullmatch(r'[a-zA-Z0-9_-]+\.webp', name):
                raise ValueError('Unsafe star texture filename: ' + name)
            names.add(name)
    if not names:
        raise ValueError('No star textures in manifest')
    digest = hashlib.sha256(b'EU-star-textures-v1\0' + raw + b'\0')
    for name in sorted(names):
        digest.update(name.encode('utf-8') + b'\0')
        digest.update(hashlib.sha256((directory / name).read_bytes()).digest())
    return digest.hexdigest()


def versioned_url(value, version):
    """Change only v; retain spelling/order of all other parameters and fragments."""
    split = next((match.start() for match in re.finditer('#', value)
                  if not (match.start() > 0 and value[match.start()-1] == '&'
                          and re.match(r'#(?:[0-9]+|x[0-9a-f]+);', value[match.start():], re.I))), None)
    before_fragment, marker, fragment = (value[:split], '#', value[split+1:]) if split is not None else (value, '', '')
    path, question, query = before_fragment.partition('?')
    if not question:
        return path + '?v=' + version + marker + fragment
    # Preserve each raw separator (including HTML entities) without re-encoding query values.
    tokens = re.split(r'(&amp;|&#38;|&#x26;|&)', query, flags=re.I)
    parts = [('', tokens[0])] + list(zip(tokens[1::2], tokens[2::2]))
    found = False
    output = []
    for separator, part in parts:
        key = unquote(unescape(part.split('=', 1)[0]))
        if key == 'v':
            if found:
                continue
            part = 'v=' + version
            found = True
        output.append(separator + part)
    joined = ''.join(output)
    if not found:
        separator = '&amp;' if '&amp;' in query else '&#38;' if '&#38;' in query else '&#x26;' if '&#x26;' in query.lower() else '&'
        joined += (separator if joined else '') + 'v=' + version
    return path + '?' + joined + marker + fragment


class AssetLinks(HTMLParser):
    """Locate only real HTML attributes; never edit comments or inline script strings."""
    def __init__(self, text):
        super().__init__(convert_charrefs=False)
        self.offsets = [0]
        for match in re.finditer('\n', text):
            self.offsets.append(match.end())
        self.links = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        raw = self.get_starttag_text()
        line, column = self.getpos()
        base = self.offsets[line - 1] + column
        for attr in ATTR.finditer(raw, TAG.match(raw).end()):
            if attr.group(1).lower() not in ('src', 'href'):
                continue
            group = next((i for i in (2, 3, 4) if attr.group(i) is not None), None)
            if group:
                self.links.append((base + attr.start(group), base + attr.end(group), attr.group(group)))

    handle_startendtag = handle_starttag


def local_asset(root, value):
    parsed = urlsplit(unescape(value))
    if parsed.scheme or parsed.netloc or value.startswith('//'):
        return None
    path = unquote(parsed.path)
    if not path.lower().endswith(('.js', '.css')):
        return None
    target = (root / path.lstrip('/')).resolve()
    if not target.is_relative_to(root.resolve()):
        raise ValueError('Local asset escapes site root: ' + value)
    if not target.is_file():
        raise ValueError('Missing local JS/CSS: ' + value)
    return target


def prepare_changes(root=ROOT):
    root = Path(root).resolve()
    asset_version = star_asset_set(root)
    loader = root / LOADER
    loader_raw = loader.read_bytes()
    text = loader_raw.decode('utf-8')
    literals = list(ASSET_LITERAL.finditer(text))
    if len(literals) != 1:
        raise ValueError('Expected exactly one guarded star asset-set literal')
    match = literals[0]
    updated_loader = (text[:match.start('version')] + asset_version + text[match.end('version'):]).encode('utf-8')
    updates = [(loader, loader_raw, updated_loader)] if updated_loader != loader_raw else []
    rows = []
    for page in sorted(root.glob('*.html')):
        if page.name.startswith(('_', '.')):
            continue
        raw = page.read_bytes()
        text = raw.decode('utf-8')
        replacements = []
        for start, end, url in AssetLinks(text).links:
            target = local_asset(root, url)
            if target is None:
                continue
            asset_raw = updated_loader if target == loader else target.read_bytes()
            new = versioned_url(url, text_version(asset_raw))
            rows.append(dict(page=page.name, path=target.relative_to(root).as_posix(), old=url, new=new))
            unquoted = text[start-1] not in ('"', "'")
            if new != url or unquoted:
                replacements.append((start, end, '"'+new+'"' if unquoted else new))
        for start, end, new in reversed(replacements):
            text = text[:start] + new + text[end:]
        updated = text.encode('utf-8')
        if updated != raw:
            updates.append((page, raw, updated))
    return updates, rows, asset_version


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--adopt', action='store_true', help='Compatibility alias; all local references are always covered')
    args = parser.parse_args(argv)
    try:
        updates, rows, asset_version = prepare_changes(ROOT)
        stale = [row for row in rows if row['old'] != row['new']]
        for path, before, after in updates:
            print(('STALE ' if args.check else 'UPDATE ') + path.relative_to(ROOT).as_posix())
        if not args.check:
            # Validate the complete plan before making any writes; retain each file's EOL bytes.
            for path, before, after in updates:
                if path.read_bytes() != before:
                    raise ValueError('Input changed after planning: ' + str(path))
            for path, before, after in updates:
                path.write_bytes(after)
        print('Local JS/CSS references: %d; stale URLs: %d; star set: %s' % (len(rows), len(stale), asset_version))
        if args.check and updates:
            return 1
        print('PASS: versions current' if args.check else 'Cache URLs updated')
        return 0
    except (OSError, ValueError, KeyError, TypeError) as error:
        print('Cache version check failed: ' + str(error))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
