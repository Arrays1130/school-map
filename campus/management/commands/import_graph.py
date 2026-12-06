"""
Import the walkway graph from the legacy `graph-data.js` file into PostgreSQL.

Usage:
    python manage.py import_graph                 # import / refresh
    python manage.py import_graph --flush         # delete existing graph first
    python manage.py import_graph --file path.js  # explicit source file
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from campus.models import Building, CampusInfo, Checkpoint, Edge, Node

IDENT_RE = re.compile(r'([A-Za-z_][A-Za-z0-9_]*)\s*:\s*"([^"]*)"')
IDENT_NUM_RE = re.compile(r"([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(-?\d+(?:\.\d+)?)")
EDGE_RE = re.compile(r'\[\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\]')


def parse_graph_js(source: str) -> tuple[list[dict], list[tuple[str, str]]]:
    """Extract node objects and edge pairs from the legacy JS file."""
    if "CAMPUS_NODES" not in source or "CAMPUS_EDGES" not in source:
        raise CommandError("Source file does not look like graph-data.js (missing CAMPUS_NODES / CAMPUS_EDGES).")

    node_section, edge_section = source.split("CAMPUS_EDGES", 1)

    nodes: list[dict] = []
    for block in re.findall(r"\{([^{}]*)\}", node_section):
        text = dict(IDENT_RE.findall(block))
        numbers = dict(IDENT_NUM_RE.findall(block))
        if "id" not in text:
            continue
        try:
            node = {
                "code": text.get("id"),
                "name": text.get("name") or text["id"],
                "short_code": text.get("code", ""),
                "zone": text.get("zone", ""),
                "kind": text.get("type", "room"),
                "floor": int(float(numbers.get("floor", 1))),
                "x": float(numbers["x"]),
                "y": float(numbers["y"]),
                "qr_code": text.get("qrCode", ""),
                "initial_heading": float(numbers["initialHeading"]) if "initialHeading" in numbers else None,
            }
        except KeyError as exc:
            raise CommandError(f"Node block missing coordinate {exc}: {block}") from exc
        nodes.append(node)

    edges = EDGE_RE.findall(edge_section)
    return nodes, edges


class Command(BaseCommand):
    help = "Import the campus walkway graph from graph-data.js into PostgreSQL."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=None, help="Path to graph-data.js")
        parser.add_argument("--flush", action="store_true", help="Delete existing nodes/edges first")

    @transaction.atomic
    def handle(self, *args, **options):
        path = Path(options["file"]) if options["file"] else Path(settings.BASE_DIR) / "frontend/src/campus-graph.json"
        if not path.exists():
            raise CommandError(f"Graph source not found: {path}")

        source = path.read_text(encoding="utf-8")
        if path.suffix == ".json":
            graph = json.loads(source)
            nodes = [dict(code=n["id"], name=n["name"], short_code=n.get("code", ""),
                          zone=n["zone"], kind=n["type"], floor=n["floor"], x=n["x"], y=n["y"],
                          qr_code=n.get("qrCode", ""), initial_heading=n.get("initialHeading"))
                     for n in graph["nodes"]]
            edges = graph["edges"]
            ids = {n["code"] for n in nodes}
            if len(ids) != len(nodes) or any(a not in ids or b not in ids for a, b in edges):
                raise CommandError("Duplicate node or unknown edge endpoint")
        else:
            nodes, edges = parse_graph_js(source)

        if options["flush"]:
            Edge.objects.all().delete()
            Checkpoint.objects.all().delete()
            Node.objects.all().delete()
            self.stdout.write("Flushed existing graph.")

        # Buildings keyed by zone so room nodes can reference them.
        buildings: dict[str, Building] = {}
        for node in nodes:
            zone = node["zone"]
            if not zone or zone in buildings:
                continue
            buildings[zone] = Building.objects.get_or_create(
                code=zone,
                defaults={"name": self._building_name(zone), "zone": zone if zone in Building.Zone.values else ""},
            )[0]

        created_nodes = 0
        node_index: dict[str, Node] = {}
        for node in nodes:
            obj, created = Node.objects.update_or_create(
                code=node["code"],
                defaults={
                    "name": node["name"],
                    "kind": node["kind"] if node["kind"] in Node.Kind.values else Node.Kind.HALLWAY,
                    "zone": node["zone"],
                    "floor": node["floor"],
                    "x": node["x"],
                    "y": node["y"],
                    "building": buildings.get(node["zone"]),
                    "qr_code": node["qr_code"],
                    "initial_heading": node["initial_heading"],
                },
            )
            node_index[node["code"]] = obj
            created_nodes += int(created)

        created_edges = 0
        skipped: list[str] = []
        for a, b in edges:
            if a not in node_index or b not in node_index:
                skipped.append(f"{a} -> {b}")
                continue
            node_a, node_b = node_index[a], node_index[b]
            if node_a.pk == node_b.pk:
                skipped.append(f"{a} -> {b} (self loop)")
                continue
            if node_a.pk > node_b.pk:
                node_a, node_b = node_b, node_a
            _, created = Edge.objects.get_or_create(a=node_a, b=node_b)
            created_edges += int(created)

        for raw in (n for n in nodes if n["qr_code"]):
            obj = node_index[raw["code"]]
            Checkpoint.objects.update_or_create(
                node=obj,
                defaults={"label": obj.name, "qr_payload": raw["qr_code"]},
            )

        info, _ = CampusInfo.objects.get_or_create(
            pk=1,
            defaults={
                "name": settings.CAMPUS_NAME,
                "short_name": settings.CAMPUS_SHORT_NAME,
                "floor_plan": "img/school_map.jpg",
                "pixels_to_meters": settings.CAMPUS_PIXELS_TO_METERS,
            },
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Imported {len(nodes)} nodes ({created_nodes} new), "
                f"{len(edges)} edges ({created_edges} new), "
                f"{Checkpoint.objects.count()} checkpoints, "
                f"{len(buildings)} buildings."
            )
        )
        if skipped:
            self.stdout.write(self.style.WARNING(f"Skipped {len(skipped)} edges: {', '.join(skipped)}"))
        self.stdout.write(f"Campus: {info.name} | nodes in DB: {Node.objects.count()}")

    @staticmethod
    def _building_name(zone: str) -> str:
        return {
            "A": "Zone A Building",
            "B": "Zone B Building",
            "C": "Zone C Building",
            "D": "Zone D Building",
            "E": "Zone E Building",
            "F": "Zone F Building",
            "JPDD": "JPDD Building",
            "PATH": "Campus Walkways",
        }.get(zone, f"{zone} Building")
