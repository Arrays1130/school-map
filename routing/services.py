"""
Shortest-path routing for the campus walkway graph.

The core (`shortest_path`) is pure: it takes plain dicts and returns plain
dicts, so it can be unit tested without a database. `route_between` is the
thin database adapter used by the API.
"""

from __future__ import annotations

import heapq
import math
from typing import Iterable

from django.conf import settings


class RoutingError(Exception):
    """Raised for unknown node codes or an unusable graph."""


# --- Turn classification -----------------------------------------------------

TURN_THRESHOLDS = {"slight": 20.0, "turn": 45.0, "sharp": 135.0}

TURN_STYLE = {
    "depart": ("fa-arrow-up", "Head toward {name}"),
    "straight": ("fa-arrow-up", "Continue straight to {name}"),
    "slight-left": ("fa-arrow-up", "Bear left toward {name}"),
    "slight-right": ("fa-arrow-up", "Bear right toward {name}"),
    "left": ("fa-arrow-left", "Turn left toward {name}"),
    "right": ("fa-arrow-right", "Turn right toward {name}"),
    "sharp-left": ("fa-rotate-left", "Sharp left toward {name}"),
    "sharp-right": ("fa-rotate-right", "Sharp right toward {name}"),
    "u-turn": ("fa-rotate-left", "Make a U-turn toward {name}"),
    "arrive": ("fa-location-dot", "Arrive at {name}"),
}


def bearing_between(a: dict, b: dict) -> float:
    """
    Compass bearing in degrees (0 = north, 90 = east, clockwise).

    Floor-plan pixels grow downward, so north is -y: atan2(dx, -dy).
    """
    return (math.degrees(math.atan2(b["x"] - a["x"], -(b["y"] - a["y"]))) + 360.0) % 360.0


def normalize_angle(diff: float) -> float:
    while diff > 180.0:
        diff -= 360.0
    while diff < -180.0:
        diff += 360.0
    return diff


def classify_turn(delta: float) -> str:
    if abs(delta) >= TURN_THRESHOLDS["sharp"]:
        return "u-turn"
    if delta >= TURN_THRESHOLDS["turn"]:
        return "right"
    if delta <= -TURN_THRESHOLDS["turn"]:
        return "left"
    if delta >= TURN_THRESHOLDS["slight"]:
        return "slight-right"
    if delta <= -TURN_THRESHOLDS["slight"]:
        return "slight-left"
    return "straight"


def _segment_meters(a: dict, b: dict, pixels_to_meters: float) -> float:
    return math.hypot(b["x"] - a["x"], b["y"] - a["y"]) * pixels_to_meters


# --- Graph -------------------------------------------------------------------


def build_adjacency(
    nodes: dict[str, dict],
    edges: Iterable[dict],
    pixels_to_meters: float,
    accessible_only: bool = False,
) -> dict[str, list[tuple[str, float]]]:
    adjacency: dict[str, list[tuple[str, float]]] = {code: [] for code in nodes}
    for edge in edges:
        a, b = edge["a"], edge["b"]
        if a not in nodes or b not in nodes:
            continue
        if edge.get("blocked"):
            continue
        if accessible_only and not edge.get("accessible", True):
            continue
        distance = edge.get("distance_m")
        if distance is None:
            distance = _segment_meters(nodes[a], nodes[b], pixels_to_meters)
        distance = float(distance)
        adjacency[a].append((b, distance))
        adjacency[b].append((a, distance))
    return adjacency


def shortest_path(
    nodes: dict[str, dict],
    edges: Iterable[dict],
    start: str,
    target: str,
    *,
    pixels_to_meters: float = 0.18,
    walking_speed: float = 1.35,
    accessible_only: bool = False,
) -> dict | None:
    """Dijkstra over the walkway graph. Returns None when no route exists."""
    if start not in nodes:
        raise RoutingError(f"Unknown start node '{start}'.")
    if target not in nodes:
        raise RoutingError(f"Unknown destination node '{target}'.")

    adjacency = build_adjacency(nodes, edges, pixels_to_meters, accessible_only)

    if start == target:
        node = nodes[start]
        return {
            "start": start,
            "destination": target,
            "path": [start],
            "nodes": [node],
            "total_meters": 0,
            "walking_seconds": 0,
            "walking_minutes": 0,
            "edge_count": 0,
            "instructions": [
                {
                    "step": 1,
                    "type": "arrive",
                    "icon": TURN_STYLE["arrive"][0],
                    "text": f"You are already at {node['name']}.",
                    "distance_m": 0,
                    "bearing": 0.0,
                    "node": start,
                    "node_name": node["name"],
                }
            ],
        }

    distances: dict[str, float] = {code: math.inf for code in nodes}
    previous: dict[str, str | None] = {code: None for code in nodes}
    distances[start] = 0.0
    queue: list[tuple[float, str]] = [(0.0, start)]
    visited: set[str] = set()

    while queue:
        current_distance, current = heapq.heappop(queue)
        if current in visited:
            continue
        visited.add(current)
        if current == target:
            break
        for neighbour, weight in adjacency[current]:
            if neighbour in visited:
                continue
            candidate = current_distance + weight
            if candidate < distances[neighbour]:
                distances[neighbour] = candidate
                previous[neighbour] = current
                heapq.heappush(queue, (candidate, neighbour))

    if distances[target] == math.inf:
        return None

    path: list[str] = []
    cursor: str | None = target
    while cursor is not None:
        path.append(cursor)
        cursor = previous[cursor]
    path.reverse()

    path_nodes = [nodes[code] for code in path]
    total_meters = round(distances[target], 1)
    seconds = round(total_meters / walking_speed) if walking_speed > 0 else 0

    return {
        "start": start,
        "destination": target,
        "path": path,
        "nodes": path_nodes,
        "total_meters": total_meters,
        "walking_seconds": seconds,
        "walking_minutes": max(1, math.ceil(seconds / 60)) if total_meters else 0,
        "edge_count": len(path) - 1,
        "instructions": build_instructions(path_nodes, pixels_to_meters),
    }


def build_instructions(path_nodes: list[dict], pixels_to_meters: float) -> list[dict]:
    """Turn-by-turn steps with icons and bearings, indexed to the path."""
    if len(path_nodes) < 2:
        return []

    instructions: list[dict] = []
    first, second = path_nodes[0], path_nodes[1]
    instructions.append(
        {
            "step": 1,
            "type": "depart",
            "icon": TURN_STYLE["depart"][0],
            "text": TURN_STYLE["depart"][1].format(name=second["name"]),
            "distance_m": round(_segment_meters(first, second, pixels_to_meters), 1),
            "bearing": round(bearing_between(first, second), 1),
            "node": first["code"],
            "node_name": first["name"],
        }
    )

    for index in range(1, len(path_nodes) - 1):
        previous_node, current_node, next_node = path_nodes[index - 1], path_nodes[index], path_nodes[index + 1]
        in_bearing = bearing_between(previous_node, current_node)
        out_bearing = bearing_between(current_node, next_node)
        turn = classify_turn(normalize_angle(out_bearing - in_bearing))
        icon, template = TURN_STYLE[turn]
        instructions.append(
            {
                "step": len(instructions) + 1,
                "type": turn,
                "icon": icon,
                "text": template.format(name=next_node["name"]),
                "distance_m": round(_segment_meters(current_node, next_node, pixels_to_meters), 1),
                "bearing": round(out_bearing, 1),
                "node": current_node["code"],
                "node_name": current_node["name"],
            }
        )

    destination = path_nodes[-1]
    instructions.append(
        {
            "step": len(instructions) + 1,
            "type": "arrive",
            "icon": TURN_STYLE["arrive"][0],
            "text": f"Arrive at {destination['name']}.",
            "distance_m": 0,
            "bearing": round(bearing_between(path_nodes[-2], destination), 1),
            "node": destination["code"],
            "node_name": destination["name"],
        }
    )
    return instructions


# --- Database adapter --------------------------------------------------------


def graph_from_db(accessible_only: bool = False) -> tuple[dict[str, dict], list[dict]]:
    """Load active nodes and usable edges as plain dicts."""
    from campus.models import Edge, Node

    nodes = {
        n.code: {
            "code": n.code,
            "name": n.name,
            "x": n.x,
            "y": n.y,
            "floor": n.floor,
            "kind": n.kind,
            "zone": n.zone,
            "qr_code": n.qr_code,
            "initial_heading": n.initial_heading,
        }
        for n in Node.objects.filter(is_active=True)
    }

    edges = [
        {
            "a": e.a.code,
            "b": e.b.code,
            "distance_m": e.distance_m,
            "accessible": e.accessible,
            "blocked": e.blocked,
            "kind": e.kind,
        }
        for e in Edge.objects.select_related("a", "b").filter(blocked=False)
    ]
    return nodes, edges


def route_between(start: str, target: str, *, accessible_only: bool = False) -> dict | None:
    nodes, edges = graph_from_db()
    return shortest_path(
        nodes,
        edges,
        start,
        target,
        pixels_to_meters=settings.CAMPUS_PIXELS_TO_METERS,
        walking_speed=settings.CAMPUS_WALKING_SPEED,
        accessible_only=accessible_only,
    )
