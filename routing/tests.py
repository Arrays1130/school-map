"""Pure unit tests for the routing engine (no database required)."""

import pytest

from routing.services import (
    RoutingError,
    bearing_between,
    classify_turn,
    normalize_angle,
    shortest_path,
)


def make_grid():
    """
    A simple + shaped corridor:

            north
              |
    west -- centre -- east
              |
            south
    """
    nodes = {
        "centre": {"code": "centre", "name": "Centre", "x": 50.0, "y": 50.0},
        "north": {"code": "north", "name": "North", "x": 50.0, "y": 0.0},
        "south": {"code": "south", "name": "South", "x": 50.0, "y": 100.0},
        "west": {"code": "west", "name": "West", "x": 0.0, "y": 50.0},
        "east": {"code": "east", "name": "East", "x": 100.0, "y": 50.0},
    }
    edges = [
        {"a": "centre", "b": "north"},
        {"a": "centre", "b": "south"},
        {"a": "centre", "b": "west"},
        {"a": "centre", "b": "east"},
    ]
    return nodes, edges


def test_bearing_points_up_for_increasing_north():
    a = {"x": 0.0, "y": 100.0}
    b = {"x": 0.0, "y": 0.0}
    assert bearing_between(a, b) == pytest.approx(0.0)
    assert bearing_between(b, a) == pytest.approx(180.0)


def test_bearing_points_east_for_increasing_x():
    a = {"x": 0.0, "y": 0.0}
    b = {"x": 100.0, "y": 0.0}
    assert bearing_between(a, b) == pytest.approx(90.0)


@pytest.mark.parametrize(
    "delta,expected",
    [
        (0.0, "straight"),
        (10.0, "straight"),
        (30.0, "slight-right"),
        (-30.0, "slight-left"),
        (90.0, "right"),
        (-90.0, "left"),
        (170.0, "u-turn"),
        (-170.0, "u-turn"),
    ],
)
def test_classify_turn(delta, expected):
    assert classify_turn(delta) == expected


def test_normalize_angle_wraps_into_range():
    assert normalize_angle(370.0) == pytest.approx(10.0)
    assert normalize_angle(-370.0) == pytest.approx(-10.0)
    assert normalize_angle(180.0) == pytest.approx(180.0)


def test_route_finds_shortest_of_two_options():
    nodes = {
        "start": {"code": "start", "name": "Start", "x": 0.0, "y": 0.0},
        "short": {"code": "short", "name": "Short", "x": 10.0, "y": 0.0},
        "long": {"code": "long", "name": "Long", "x": 90.0, "y": 0.0},
        "end": {"code": "end", "name": "End", "x": 100.0, "y": 0.0},
    }
    edges = [
        {"a": "start", "b": "short"},
        {"a": "short", "b": "end"},
        {"a": "start", "b": "long"},
        {"a": "long", "b": "end"},
    ]
    result = shortest_path(nodes, edges, "start", "end", pixels_to_meters=1.0)
    assert result["path"] == ["start", "short", "end"]
    assert result["total_meters"] == pytest.approx(100.0)


def test_route_produces_turn_instructions():
    """Walking north then turning toward the east wing is a right turn."""
    nodes, edges = make_grid()
    result = shortest_path(nodes, edges, "south", "east", pixels_to_meters=1.0)
    assert result["path"] == ["south", "centre", "east"]
    types = [step["type"] for step in result["instructions"]]
    assert types == ["depart", "right", "arrive"]
    assert result["instructions"][0]["bearing"] == pytest.approx(0.0)
    assert result["instructions"][-1]["icon"] == "fa-location-dot"


def test_straight_route_is_reported_as_straight():
    nodes = {
        "a": {"code": "a", "name": "A", "x": 0.0, "y": 0.0},
        "b": {"code": "b", "name": "B", "x": 0.0, "y": 50.0},
        "c": {"code": "c", "name": "C", "x": 0.0, "y": 100.0},
    }
    edges = [{"a": "a", "b": "b"}, {"a": "b", "b": "c"}]
    result = shortest_path(nodes, edges, "a", "c", pixels_to_meters=1.0)
    assert [s["type"] for s in result["instructions"]] == ["depart", "straight", "arrive"]


def test_same_start_and_destination_arrives_immediately():
    nodes, edges = make_grid()
    result = shortest_path(nodes, edges, "east", "east")
    assert result["total_meters"] == 0
    assert result["path"] == ["east"]
    assert result["instructions"][0]["type"] == "arrive"


def test_unreachable_destination_returns_none():
    nodes, edges = make_grid()
    nodes["island"] = {"code": "island", "name": "Island", "x": 500.0, "y": 500.0}
    assert shortest_path(nodes, edges, "centre", "island") is None


def test_unknown_node_raises_routing_error():
    nodes, edges = make_grid()
    with pytest.raises(RoutingError):
        shortest_path(nodes, edges, "centre", "nowhere")


def test_blocked_edge_is_ignored():
    nodes, edges = make_grid()
    edges = [dict(edge) for edge in edges]
    edges[3]["blocked"] = True  # centre <-> east
    assert shortest_path(nodes, edges, "centre", "east") is None


def test_accessible_filter_skips_stairs():
    nodes = {
        "lobby": {"code": "lobby", "name": "Lobby", "x": 0.0, "y": 0.0},
        "stairs": {"code": "stairs", "name": "Stairs", "x": 10.0, "y": 0.0},
        "ramp": {"code": "ramp", "name": "Ramp", "x": 10.0, "y": 100.0},
        "floor2": {"code": "floor2", "name": "Floor 2", "x": 100.0, "y": 0.0},
    }
    edges = [
        {"a": "lobby", "b": "stairs", "accessible": False, "kind": "stairs"},
        {"a": "stairs", "b": "floor2", "accessible": False, "kind": "stairs"},
        {"a": "lobby", "b": "ramp", "accessible": True},
        {"a": "ramp", "b": "floor2", "accessible": True},
    ]
    wheelchair = shortest_path(nodes, edges, "lobby", "floor2", pixels_to_meters=1.0, accessible_only=True)
    assert wheelchair["path"] == ["lobby", "ramp", "floor2"]

    anyone = shortest_path(nodes, edges, "lobby", "floor2", pixels_to_meters=1.0, accessible_only=False)
    assert anyone["path"] == ["lobby", "stairs", "floor2"]


def test_explicit_edge_distance_overrides_pixel_math():
    nodes = {
        "a": {"code": "a", "name": "A", "x": 0.0, "y": 0.0},
        "b": {"code": "b", "name": "B", "x": 1000.0, "y": 0.0},
    }
    edges = [{"a": "a", "b": "b", "distance_m": 42.0}]
    result = shortest_path(nodes, edges, "a", "b", pixels_to_meters=0.18)
    assert result["total_meters"] == pytest.approx(42.0)


def test_walking_time_uses_speed_setting():
    nodes = {
        "a": {"code": "a", "name": "A", "x": 0.0, "y": 0.0},
        "b": {"code": "b", "name": "B", "x": 0.0, "y": 100.0},
    }
    edges = [{"a": "a", "b": "b", "distance_m": 135.0}]
    result = shortest_path(nodes, edges, "a", "b", walking_speed=1.35)
    assert result["walking_seconds"] == pytest.approx(100)
    assert result["walking_minutes"] == 2
