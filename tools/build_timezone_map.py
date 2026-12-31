#!/usr/bin/env python3
"""Build a world SVG split by actual timezone polygons.

Run from the project with: python3 tools/build_timezone_map.py
Requires Shapely 2.0+ (see requirements-build.txt). The source archives are
cached locally under data/ and ignored by Git; only the compact generated SVG
and territory index are published.
"""
from __future__ import annotations

import html
import json
import urllib.request
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from shapely import make_valid
from shapely.geometry import GeometryCollection, shape
from shapely.ops import unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
ASSETS = ROOT / "assets"
RELEASE = "2026f"
ARCHIVE_URL = (
    "https://github.com/evansiroky/timezone-boundary-builder/releases/download/"
    f"{RELEASE}/timezones-1970.geojson.zip"
)
NAMES_URL = (
    "https://github.com/evansiroky/timezone-boundary-builder/releases/download/"
    f"{RELEASE}/timezone-names-1970.json"
)
ARCHIVE = DATA / "timezones-1970.geojson.zip"
NAMES_FILE = DATA / "timezone-names-1970.json"

# Some country boundary files fold dependent islands into the sovereign
# polygon instead of emitting their ISO code as a separate feature.
TERRITORY_PARENTS = {
    "GF": "FR", "GP": "FR", "MQ": "FR", "RE": "FR", "YT": "FR",
    "BQ": "NL", "TK": "NZ",
}


def download_if_missing(path: Path, url: str, minimum_size: int = 1) -> None:
    if path.exists() and path.stat().st_size >= minimum_size:
        return
    request = urllib.request.Request(url, headers={"User-Agent": "Cue-2027-world-map/1.0"})
    with urllib.request.urlopen(request, timeout=120) as response:
        path.write_bytes(response.read())


def download_boundaries() -> dict:
    download_if_missing(ARCHIVE, ARCHIVE_URL, 1_000_000)
    with zipfile.ZipFile(ARCHIVE) as source:
        names = [name for name in source.namelist() if name.endswith(".json")]
        if not names:
            raise ValueError("The timezone boundary archive has no GeoJSON file")
        with source.open(names[0]) as stream:
            return json.load(stream)


def zone_index() -> dict[str, list[str]]:
    table = Path("/usr/share/zoneinfo/zone1970.tab")
    if not table.exists():
        raise FileNotFoundError("IANA zone1970.tab was not found on this system")
    result: dict[str, set[str]] = {}
    for line in table.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        fields = line.split("\t")
        if len(fields) < 3:
            continue
        zone = fields[2]
        for code in fields[0].split(","):
            result.setdefault(code, set()).add(zone)
    return {code: sorted(zones) for code, zones in result.items()}


def iter_polygons(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from iter_polygons(part)


def ring_path(coords, width: int, height: int) -> str:
    points = list(coords)
    if len(points) < 4:
        return ""
    projected = [((lon + 180) * width / 360, (90 - lat) * height / 180) for lon, lat in points]
    out = [f"M{projected[0][0]:.2f},{projected[0][1]:.2f}"]
    out.extend(f"L{x:.2f},{y:.2f}" for x, y in projected[1:])
    out.append("Z")
    return "".join(out)


def geometry_path(geometry, width: int, height: int) -> str:
    simplified = geometry.simplify(0.018, preserve_topology=True)
    paths = []
    for polygon in iter_polygons(simplified):
        path = ring_path(polygon.exterior.coords, width, height)
        for interior in polygon.interiors:
            path += ring_path(interior.coords, width, height)
        if path:
            paths.append(path)
    return "".join(paths)


def crossing_utc(zone: str) -> int:
    local_midnight = datetime(2027, 1, 1, 0, 0, 0, tzinfo=ZoneInfo(zone))
    return int(local_midnight.astimezone(timezone.utc).timestamp())


def friendly_zone(zone: str) -> str:
    return zone.rsplit("/", 1)[-1].replace("_", " ")


def svg_path(iso: str, name: str, zone: str | None, crossing: int | None,
             geometry, width: int, height: int) -> str:
    d = geometry_path(geometry, width, height)
    if not d:
        return ""
    safe_iso = html.escape(iso, quote=True)
    safe_name = html.escape(name, quote=True)
    safe_zone = html.escape(zone or "", quote=True)
    safe_crossing = "" if crossing is None else str(crossing)
    territory = f"{name} · {friendly_zone(zone)}" if zone else f"{name} · fuseau non renseigné"
    safe_territory = html.escape(territory, quote=True)
    title = html.escape(territory, quote=True)
    return (
        f'<path class="country" data-iso="{safe_iso}" data-name="{safe_name}" '
        f'data-zone="{safe_zone}" data-crossing-utc="{safe_crossing}" '
        f'data-territory="{safe_territory}" d="{d}"><title>{title}</title></path>'
    )


def territory_record(iso: str, country: str, zone: str) -> dict:
    return {
        "iso2": iso,
        "country": country,
        "zone": zone,
        "zoneLabel": friendly_zone(zone),
        "label": f"{country} · {friendly_zone(zone)}",
        "crossingUtc": crossing_utc(zone),
    }


def main() -> None:
    country_geo = json.loads((DATA / "countries.geojson").read_text(encoding="utf-8"))
    app_data = json.loads((DATA / "countries-2027.json").read_text(encoding="utf-8"))
    timezone_geo = download_boundaries()
    download_if_missing(NAMES_FILE, NAMES_URL, 1_000)
    merged_names = json.loads(NAMES_FILE.read_text(encoding="utf-8"))
    country_data = {record["iso2"]: record for record in app_data["countries"]}
    iana_zones_by_iso = zone_index()
    territory_children: dict[str, list[dict]] = defaultdict(list)
    for child_iso, parent_iso in TERRITORY_PARENTS.items():
        if child_iso in country_data:
            territory_children[parent_iso].append(country_data[child_iso])

    # Each 1970 polygon has one representative tzid. Match it only to ISO
    # countries whose IANA zone list contains a member of that merged group.
    members_by_tzid = {tzid: set(members) for tzid, members in merged_names.items()}
    country_features = []
    country_geometries = []
    for index, feature in enumerate(country_geo["features"]):
        props = feature.get("properties", {})
        raw_iso = props.get("ISO3166-1-Alpha-2", "")
        iso = raw_iso if raw_iso and raw_iso != "-99" else f"area-{index}"
        record = country_data.get(iso)
        source_name = props.get("name", "Zone sans nom")
        name = (record or {}).get("nameFr") or source_name
        source_zones = set((record or {}).get("zones") or iana_zones_by_iso.get(iso, []))
        zone_targets = {zone: iso for zone in source_zones}
        for child in territory_children.get(iso, []):
            for zone in child.get("zones", []):
                source_zones.add(zone)
                zone_targets[zone] = child["iso2"]
        geom = make_valid(shape(feature["geometry"]))
        country_features.append({
            "iso": iso,
            "name": name,
            "geometry": geom,
            "source_zones": source_zones,
            "zone_targets": zone_targets,
        })
        country_geometries.append(geom)

    tree = STRtree(country_geometries)
    width, height = 1440, 720
    chunks = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-label="Carte du monde découpée par fuseaux horaires, chaque territoire passe au bleu à son minuit local du 1er janvier 2027">',
        f'<rect class="ocean" x="0" y="0" width="{width}" height="{height}"/>',
    ]
    for lon in range(-120, 181, 60):
        x = (lon + 180) * width / 360
        chunks.append(f'<line class="graticule" x1="{x:.1f}" y1="0" x2="{x:.1f}" y2="{height}"/>')
    for lat in (-60, -30, 0, 30, 60):
        y = (90 - lat) * height / 180
        chunks.append(f'<line class="graticule" x1="0" y1="{y:.1f}" x2="{width}" y2="{y:.1f}"/>')

    coverage: dict[int, list] = defaultdict(list)
    territories: dict[tuple[str, str], dict] = {}
    path_count = 0

    for feature in timezone_geo["features"]:
        canonical_zone = feature.get("properties", {}).get("tzid")
        if not canonical_zone:
            continue
        merged_members = members_by_tzid.get(canonical_zone, {canonical_zone})
        zone_geom = make_valid(shape(feature["geometry"]))
        for raw_index in tree.query(zone_geom, predicate="intersects"):
            index = int(raw_index)
            country = country_features[index]
            matching_zones = sorted(country["source_zones"] & merged_members)
            if not matching_zones:
                continue
            clipped = zone_geom.intersection(country["geometry"])
            if clipped.is_empty or clipped.area < 1e-10:
                continue
            coverage[index].append(clipped)
            for display_zone in matching_zones:
                target_iso = country["zone_targets"].get(display_zone, country["iso"])
                target_record = country_data.get(target_iso, {})
                target_name = target_record.get("nameFr") or country["name"]
                crossing = crossing_utc(display_zone)
                path = svg_path(target_iso, target_name, display_zone, crossing, clipped, width, height)
                if path:
                    chunks.append(path)
                    path_count += 1
                if target_iso in country_data:
                    territories[(target_iso, display_zone)] = territory_record(
                        target_iso, target_name, display_zone,
                    )

    # Keep all country geometry that has no exact timezone coverage as a white,
    # untimed path. Never infer a timezone for a gap from its nearest neighbor.
    unassigned = 0
    for index, country in enumerate(country_features):
        covered = coverage.get(index, [])
        missing = country["geometry"].difference(unary_union(covered)) if covered else country["geometry"]
        polygons = [polygon for polygon in iter_polygons(missing) if polygon.area >= 1e-8]
        unassigned += len(polygons)
        path = svg_path(country["iso"], country["name"], None, None, GeometryCollection(polygons), width, height)
        if path:
            chunks.append(path)
            path_count += 1

    chunks.append('<g id="frontier" class="frontier" aria-hidden="true"><line id="frontier-line" x1="0" y1="0" x2="0" y2="720"/><circle id="frontier-dot" cx="0" cy="360" r="5"/></g>')
    chunks.append("</svg>")
    (ASSETS / "world.svg").write_text("\n".join(chunks) + "\n", encoding="utf-8")

    output = {
        "source": f"Timezone Boundary Builder {RELEASE}, OpenStreetMap data, ODbL 1.0",
        "territoryMethod": "Country polygons clipped to the corresponding IANA timezone polygons; a territory changes color at its local midnight.",
        "territories": sorted(territories.values(), key=lambda item: (item["crossingUtc"], item["country"], item["zone"])),
    }
    (DATA / "timezone-territories.json").write_text(
        json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Built {path_count} timezone pieces across {len(territories)} country/timezone territories.")
    print(f"Unassigned map fragments kept white: {unassigned}.")
    print(f"SVG size: {(ASSETS / 'world.svg').stat().st_size:,} bytes.")
    print(f"Territory index size: {(DATA / 'timezone-territories.json').stat().st_size:,} bytes.")


if __name__ == "__main__":
    main()
