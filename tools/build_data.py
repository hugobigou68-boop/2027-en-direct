#!/usr/bin/env python3
"""Build compact local data assets for the 2027 live world map.

Run with: python3 tools/build_data.py
Requires: python3 -m pip install shapely
"""
from __future__ import annotations

import csv
import html
import json
from datetime import datetime, timezone
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

from shapely.geometry import shape

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
ASSETS = ROOT / "assets"
DATA.mkdir(exist_ok=True)
ASSETS.mkdir(exist_ok=True)

SOURCES = {
    "countries.geojson": "https://raw.githubusercontent.com/datasets/geo-countries/main/data/countries.geojson",
    "countries-reference.json": "https://raw.githubusercontent.com/mledoze/countries/master/countries.json",
    "population-by-country.csv": "https://datahub.io/commons/un-wpp/_r/-/data/population-by-country.csv",
}


def download_if_missing(filename: str, url: str) -> Path:
    target = DATA / filename
    if not target.exists():
        request = urllib.request.Request(url, headers={"User-Agent": "Cue-2027-world-map/1.0"})
        target.write_bytes(urllib.request.urlopen(request, timeout=90).read())
    return target


def fr_name(country: dict) -> str:
    translations = country.get("translations", {})
    french = translations.get("fra", {})
    return french.get("common") or country.get("name", {}).get("common") or country["cca2"]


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


def make_world_svg(features: list[dict], countries_by_iso: dict[str, dict]) -> None:
    width, height = 1440, 720
    chunks = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" role="img" aria-label="Carte du monde : pays déjà passés en 2027 en bleu">',
        '<rect class="ocean" x="0" y="0" width="1440" height="720"/>',
    ]
    # Subtle longitude and latitude guides.
    for lon in range(-120, 181, 60):
        x = (lon + 180) * width / 360
        chunks.append(f'<line class="graticule" x1="{x:.1f}" y1="0" x2="{x:.1f}" y2="720"/>')
    for lat in (-60, -30, 0, 30, 60):
        y = (90 - lat) * height / 180
        chunks.append(f'<line class="graticule" x1="0" y1="{y:.1f}" x2="1440" y2="{y:.1f}"/>')
    # Boundaries come from Natural Earth 1:10m; simplify below screen-level detail.
    for index, feature in enumerate(features):
        props = feature.get("properties", {})
        iso = props.get("ISO3166-1-Alpha-2", "")
        source_name = props.get("name", "Zone sans nom")
        if source_name == "Kosovo" and iso == "-99":
            iso = "XK"
        country = countries_by_iso.get(iso)
        display_name = (country or {}).get("nameFr") or source_name
        geom = shape(feature["geometry"]).simplify(0.035, preserve_topology=True)
        if geom.is_empty:
            continue
        paths: list[str] = []
        for polygon in iter_polygons(geom):
            path = ring_path(polygon.exterior.coords, width, height)
            for interior in polygon.interiors:
                path += ring_path(interior.coords, width, height)
            if path:
                paths.append(path)
        if not paths:
            continue
        data_iso = html.escape(iso if iso and iso != "-99" else f"area-{index}", quote=True)
        data_name = html.escape(display_name, quote=True)
        chunks.append(f'<path class="country" data-iso="{data_iso}" data-name="{data_name}" d="{"".join(paths)}"><title>{html.escape(display_name)}</title></path>')
    chunks.append('<g id="frontier" class="frontier" aria-hidden="true"><line id="frontier-line" x1="0" y1="0" x2="0" y2="720"/><circle id="frontier-dot" cx="0" cy="360" r="5"/></g>')
    chunks.append("</svg>")
    (ASSETS / "world.svg").write_text("\n".join(chunks) + "\n", encoding="utf-8")


def main() -> None:
    geo_path = download_if_missing("countries.geojson", SOURCES["countries.geojson"])
    ref_path = download_if_missing("countries-reference.json", SOURCES["countries-reference.json"])
    pop_path = download_if_missing("population-by-country.csv", SOURCES["population-by-country.csv"])

    references = json.loads(ref_path.read_text(encoding="utf-8"))
    # 193 UN member states plus the Holy See and Palestine (two observer states).
    selected = [country for country in references if country.get("membership", {}).get("un")]
    selected += [country for country in references if country.get("cca2") in {"VA", "PS"}]
    selected = list({country["cca2"]: country for country in selected}.values())
    selected.sort(key=lambda country: country["cca2"])
    if len(selected) != 195:
        raise ValueError(f"Expected 195 sovereign states/observers, found {len(selected)}")

    populations: dict[str, int] = {}
    world_population = None
    with pop_path.open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            if row.get("year") != "2027":
                continue
            if row.get("location") == "World":
                world_population = int(row["population"])
            if row.get("iso3"):
                populations[row["iso3"]] = int(row["population"])
    if world_population is None:
        raise ValueError("Missing UN WPP 2027 world population projection")

    zones = zone_index()
    selected_codes = {country["cca2"] for country in selected}
    # UN population includes dependent territories and other areas, in addition
    # to the 195 states in the separate country counter.
    population_areas = [country for country in references if country["cca3"] in populations and country["cca2"] in zones]
    kosovo = next((country for country in references if country["cca2"] == "XK"), None)
    if kosovo and "XKX" in populations and "XK" in zones:
        population_areas.append({**kosovo, "cca3": "XKX"})
    country_records = []
    for country in sorted(population_areas, key=lambda item: item["cca2"]):
        iso2 = country["cca2"]
        iso3 = country["cca3"]
        if iso2 not in zones:
            raise ValueError(f"No IANA timezone mapping for {iso2}")
        if iso3 not in populations:
            raise ValueError(f"No UN WPP 2027 population for {iso3}")
        crossing_instants = sorted({
            int(datetime(2027, 1, 1, 0, 0, tzinfo=ZoneInfo(zone)).astimezone(timezone.utc).timestamp())
            for zone in zones[iso2]
        })
        country_records.append({
            "iso2": iso2,
            "iso3": iso3,
            "name": country.get("name", {}).get("common", iso2),
            "nameFr": fr_name(country),
            "population2027": populations[iso3],
            "countAsState": iso2 in selected_codes,
            "zones": zones[iso2],
            "crossingsUtc": crossing_instants,
        })

    geo = json.loads(geo_path.read_text(encoding="utf-8"))
    countries_by_iso = {country["iso2"]: country for country in country_records}
    make_world_svg(geo["features"], countries_by_iso)
    output = {
        "year": 2027,
        "worldPopulation2027": world_population,
        "statesTracked": len(selected),
        "populationSource": "UN World Population Prospects 2024, medium variant; DataHub mirror updated 2026-12-22",
        "timezoneSource": "IANA Time Zone Database, zone1970.tab",
        "populationMethod": "Country population split equally among distinct local New Year crossing instants; approximate for countries with multiple time zones.",
        "countries": country_records,
    }
    (DATA / "countries-2027.json").write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Built {len(geo['features'])} map features, {len(selected)} states and {len(country_records)} population areas, world population {world_population:,}.")
    print(f"Map SVG size: {(ASSETS / 'world.svg').stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
