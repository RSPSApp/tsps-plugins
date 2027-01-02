import argparse
import os
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "dist" / "server-source"
MAX_PLUGIN_BYTES = 64 * 1024 ** 2


SUFFIXES = {"items": ".json", "objects": ".json", "npcs": ".json", "models": ".dat", "sprites": ".png"}
FOLDERS = {
    "animations": ("seq.dat", r"seq\.dat|keyframes\.dat|framemap-[0-9]+\.dat|frames/[0-9]+-[0-9]+\.dat|info\.json"),
    "graphics": ("spotanim.dat", r"spotanim\.dat|graphic\.json|info\.json"),
}


def cache_files(directory, cache):
    if not isinstance(cache, dict):
        raise ValueError("Expected cache maps in plugin.json")
    root = directory / "cache"
    if root.is_symlink() or (root.exists() and not root.is_dir()):
        raise ValueError("Invalid cache directory")
    paths = {}
    for path in sorted(root.rglob("*")):
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise ValueError(f"Invalid cache entry: {path}")
        if path.is_file():
            paths[path.relative_to(root).as_posix()] = path

    claimed = set()
    for group, declarations in cache.items():
        if (group not in SUFFIXES and group not in FOLDERS) or not isinstance(declarations, dict):
            raise ValueError(f"Invalid cache group: {group}")
        for alias, name in declarations.items():
            if (not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", alias) or not isinstance(name, str)
                    or not all(re.fullmatch(r"[a-zA-Z0-9_-][a-zA-Z0-9_.-]*", part) and not part.endswith(".")
                               for part in name.split("/"))):
                raise ValueError(f"Invalid cache declaration: {group}.{alias}")
            if group in FOLDERS:
                required, pattern = FOLDERS[group]
                matches = [key for key in paths if key.startswith(name + "/") and re.fullmatch(pattern, key[len(name)+1:])]
                if name + "/" + required not in matches:
                    raise ValueError(f"Missing cache/{name}/{required}")
            else:
                if name not in paths or not name.endswith(SUFFIXES[group]):
                    raise ValueError(f"Missing or invalid cache/{name}")
                matches = [name]
            for key in matches:
                if key.lower() in claimed:
                    raise ValueError(f"Duplicate cache/{key}")
                claimed.add(key.lower())
                yield "cache/" + key, paths.pop(key)
    if paths:
        raise ValueError(f"Undeclared cache/{next(iter(paths))}")


def package_plugin(plugin_id, expected_version=None):
    if not re.fullmatch(r"[a-z][a-z0-9-]{0,63}", plugin_id):
        raise ValueError("Invalid plugin ID")
    directory = SOURCE / "plugins" / plugin_id
    manifest_path = directory / "plugin.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if (
        manifest["format"] != 1
        or manifest["id"] != plugin_id
        or not re.fullmatch(r"[A-Za-z][A-Za-z0-9]{0,63}", manifest["name"])
        or not re.fullmatch(r"[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}", manifest["version"])
        or not isinstance(manifest["description"], str)
        or len(manifest["description"]) > 500
    ):
        raise ValueError("Invalid plugin manifest")

    if expected_version is not None and manifest["version"] != expected_version:
        raise ValueError(f"{plugin_id}: manifest version does not match catalogue.json")

    output = ROOT / "dist" / f'{plugin_id}-{manifest["version"]}.zip'
    entry_name = f'{manifest["name"]}.plugin.js'
    source = manifest.pop("source", None)
    entry_path = directory / entry_name
    # A committed entry ships as it is; scripts/check-bundles.mjs compares it with its source.
    if source is None or entry_path.exists():
        entry = entry_path.read_bytes()
    else:
        entry = subprocess.check_output(
            ["node", ROOT / "scripts" / "bundle-source.mjs", directory, source]
        )
    if "botPlans" in manifest:
        plans = []
        ids = manifest["botPlans"]
        if not isinstance(ids, list):
            raise ValueError("botPlans must be a list")
        declared = set()
        for plan_id in ids:
            if not isinstance(plan_id, str) or not re.fullmatch(r"[a-z][a-z0-9_-]{0,47}", plan_id):
                raise ValueError("Invalid bot plan id")
            if plan_id.endswith("_solo") or plan_id in declared:
                raise ValueError(f"Reserved or duplicate bot plan id {plan_id}")
            declared.add(plan_id)
            plan = json.loads((directory / "plans" / f"{plan_id}.json").read_text(encoding="utf-8"))
            if plan.get("id") != plan_id or not plan.get("rows"):
                raise ValueError(f"Invalid bot plan {plan_id}")
            plans.append(plan)
        manifest["botPlans"] = plans
    manifest.pop("config", None)
    config = json.loads(subprocess.check_output(
        ["node", ROOT / "scripts" / "plugin-config.cjs", "-", manifest.get("category", "Community")], input=entry
    ))
    if config:
        manifest["config"] = config
    files = {
        manifest_path.name: json.dumps(manifest, ensure_ascii=False, indent=4).encode("utf-8") + b"\n",
        entry_name: entry,
    }
    if any(not data or len(data) > MAX_PLUGIN_BYTES for data in files.values()):
        raise ValueError("Each plugin file must be between 1 byte and 64 MiB")
    total = sum(map(len, files.values()))
    if total > MAX_PLUGIN_BYTES:
        raise ValueError("Expanded plugin exceeds 64 MiB")
    cache = manifest.get("cache", {})
    definitions = {k: v for k, v in cache.items() if k in ("items", "npcs", "objects")}
    for name, path in cache_files(directory, cache):
        size = path.stat().st_size
        if not size or total + size > MAX_PLUGIN_BYTES:
            raise ValueError(f"{name} is empty or expanded plugin exceeds 64 MiB")
        total += size
    for group in definitions.values():
        for file in group.values():
            files["cache/" + file] = (directory / "cache" / file).read_bytes()
    output.parent.mkdir(exist_ok=True)
    if cache.keys() - definitions.keys():
        server = Path(os.environ.get("TSPS_ROOT", ROOT.parent / "tsps")).resolve() / "server"
        compiler = server / "scripts/build-plugin-pack.cjs"
        if not compiler.is_file():
            raise ValueError("Set TSPS_ROOT to a TSPS checkout with the plugin pack compiler")
        subprocess.run(["node", compiler, directory, output.parent / "cache"], cwd=server, check=True)
        manifest["assetPack"] = json.loads((directory / "asset-pack.json").read_text())
        manifest["cache"] = definitions
        files["plugin.json"] = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode() + b"\n"
        if sum(map(len, files.values())) > MAX_PLUGIN_BYTES:
            raise ValueError("Expanded plugin exceeds 64 MiB")
    with ZipFile(output, "w") as archive:
        for name, data in files.items():
            archive.writestr(ZipInfo(name), data, ZIP_DEFLATED)
    if output.stat().st_size > MAX_PLUGIN_BYTES:
        output.unlink()
        raise ValueError("Plugin ZIP must be at most 64 MiB")
    return output


def package_catalogue():
    catalogue = json.loads((SOURCE / "catalogue.json").read_text(encoding="utf-8"))
    if catalogue.get("format") != 1 or not isinstance(catalogue.get("plugins"), list):
        raise ValueError("Invalid plugin catalogue")

    seen = set()
    for entry in catalogue["plugins"]:
        if not isinstance(entry, dict) or not all(
            isinstance(entry.get(field), str) and entry[field].strip()
            for field in ("id", "name", "author", "category", "version", "description")
        ):
            raise ValueError("Invalid plugin catalogue entry")
        plugin_id = entry["id"]
        if plugin_id in seen:
            raise ValueError(f"Duplicate plugin ID in catalogue.json: {plugin_id}")
        seen.add(plugin_id)
        yield package_plugin(plugin_id, expected_version=entry["version"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build importable TSPS plugin ZIPs.")
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("plugin_id", nargs="?")
    target.add_argument("--catalogue", action="store_true", help="Build all packages listed in catalogue.json")
    args = parser.parse_args()
    subprocess.run(["node", "scripts/catalogues.mjs", "server", "--stage"], cwd=ROOT, check=True)
    packages = package_catalogue() if args.catalogue else [package_plugin(args.plugin_id)]
    for package in packages:
        print(package.relative_to(ROOT))
