import json
from pathlib import Path

from django.conf import settings
from django.shortcuts import render
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from routing.services import RoutingError, route_between

from .models import Building, CampusInfo, Category, Checkpoint, Destination, Edge, Node
from .serializers import (
    BuildingSerializer,
    CampusInfoSerializer,
    CategorySerializer,
    CheckpointSerializer,
    DestinationSerializer,
    EdgeSerializer,
    NodeSerializer,
)


def _campus_info() -> CampusInfo | None:
    return CampusInfo.objects.first()


def _campus_data_payload() -> dict:
    """Consolidated campus payload from PostgreSQL for the TikTok AR navigation UI."""
    info = _campus_info()
    categories = CategorySerializer(Category.objects.all(), many=True).data
    destinations = DestinationSerializer(Destination.objects.all(), many=True).data

    # Load walkway nodes and edges for Dijkstra routing
    graph_file = Path(settings.BASE_DIR) / "database" / "campus_data.json"
    raw_graph = {}
    if graph_file.exists():
        try:
            raw_graph = json.loads(graph_file.read_text(encoding="utf-8"))
        except Exception:
            pass

    nodes = raw_graph.get("nodes", [])
    edges = raw_graph.get("edges", [])

    campus_info = {
        "name": info.name if info else settings.CAMPUS_NAME,
        "short_name": info.short_name if info else settings.CAMPUS_SHORT_NAME,
        "center": {
            "lat": float(info.latitude) if info and info.latitude else 7.2084652,
            "lng": float(info.longitude) if info and info.longitude else 124.5390102,
        },
        "default_zoom": 19,
    }

    return {
        "campus_info": campus_info,
        "categories": categories,
        "destinations": destinations,
        "nodes": nodes,
        "edges": edges,
        "storage_mode": "postgresql",
        "database": "PostgreSQL 18",
    }


def _bootstrap_payload() -> dict:
    """JSON shape the existing Leaflet/Three.js frontend already understands."""
    info = _campus_info()
    pixels_to_meters = info.pixels_to_meters if info else settings.CAMPUS_PIXELS_TO_METERS
    floor_plan = info.floor_plan if info else "img/school_map.jpg"

    nodes = [
        {
            "id": n.code,
            "name": n.name,
            "code": n.qr_code or n.code,
            "zone": n.zone,
            "floor": n.floor,
            "y": n.y,
            "x": n.x,
            "type": n.kind,
            "qrCode": n.qr_code,
            "initialHeading": n.initial_heading,
        }
        for n in Node.objects.filter(is_active=True).order_by("id")
    ]
    edges = [[e.a.code, e.b.code] for e in Edge.objects.filter(blocked=False).select_related("a", "b")]
    config = {
        "name": info.name if info else settings.CAMPUS_NAME,
        "shortName": info.short_name if info else settings.CAMPUS_SHORT_NAME,
        "bounds": settings.CAMPUS_BOUNDS,
        "imagePath": f"{settings.STATIC_URL}{floor_plan}".replace("//", "/"),
        "pixelsToMeters": pixels_to_meters,
        "defaultStartNode": settings.CAMPUS_DEFAULT_START,
    }
    return {"config": config, "nodes": nodes, "edges": edges}


def index(request):
    """Serve the authentic TikTok AR navigation UI backed by PostgreSQL."""
    payload = _campus_data_payload()
    return render(
        request,
        "index.html",
        {
            "campus": payload["campus_info"],
            "campus_data": payload,
            "destinations_count": len(payload["destinations"]),
            "nodes_count": len(payload["nodes"]),
            "edges_count": len(payload["edges"]),
        },
    )


class BuildingViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Building.objects.all()
    serializer_class = BuildingSerializer
    filterset_fields = ["zone"]
    search_fields = ["code", "name", "description"]


class NodeViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Node.objects.select_related("building").all()
    serializer_class = NodeSerializer
    filterset_fields = ["kind", "zone", "floor", "building", "is_active"]
    search_fields = ["code", "name", "qr_code"]
    ordering_fields = ["name", "code", "floor"]

    @action(detail=False, methods=["get"])
    def checkpoints(self, request):
        qs = self.get_queryset().exclude(qr_code="")
        return Response(NodeSerializer(qs, many=True).data)


class EdgeViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Edge.objects.select_related("a", "b").all()
    serializer_class = EdgeSerializer
    filterset_fields = ["kind", "accessible", "blocked"]
    search_fields = ["a__code", "b__code"]


class CheckpointViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Checkpoint.objects.select_related("node").all()
    serializer_class = CheckpointSerializer
    search_fields = ["label", "qr_payload"]


class CampusDataView(APIView):
    """Returns full campus dataset from PostgreSQL for the TikTok AR navigation frontend."""

    def get(self, request):
        return Response(_campus_data_payload())


class DestinationViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Destination.objects.all()
    serializer_class = DestinationSerializer
    filterset_fields = ["category", "floor"]
    search_fields = ["name", "code", "building_name", "description"]


class CampusInfoView(APIView):
    def get(self, request):
        info = _campus_info()
        if info is None:
            return Response({"detail": "Campus information not configured."}, status=status.HTTP_404_NOT_FOUND)
        return Response(CampusInfoSerializer(info).data)


class GraphView(APIView):
    """Everything the map needs to draw itself in one request."""

    def get(self, request):
        return Response(_bootstrap_payload())


class RouteView(APIView):
    """GET /api/route/?start=guard_house&dest=comlab_1&accessible=1"""

    def get(self, request):
        start = request.query_params.get("start") or request.query_params.get("from")
        dest = request.query_params.get("dest") or request.query_params.get("to")
        if not start or not dest:
            return Response(
                {"detail": "Both 'start' and 'dest' node codes are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        accessible_only = request.query_params.get("accessible", "").lower() in {"1", "true", "yes"}
        try:
            result = route_between(start, dest, accessible_only=accessible_only)
        except RoutingError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)

        if result is None:
            return Response(
                {"detail": f"No walkable route between '{start}' and '{dest}'."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(result)


class HealthView(APIView):
    def get(self, request):
        return Response(
            {
                "status": "ok",
                "nodes": Node.objects.count(),
                "edges": Edge.objects.count(),
                "buildings": Building.objects.count(),
            }
        )
