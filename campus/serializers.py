from rest_framework import serializers

from .models import Building, CampusInfo, Category, Checkpoint, Destination, Edge, Node


class CategorySerializer(serializers.ModelSerializer):
    id = serializers.CharField(source="slug", read_only=True)

    class Meta:
        model = Category
        fields = ["id", "slug", "name", "icon", "color"]


class DestinationSerializer(serializers.ModelSerializer):
    id = serializers.CharField(source="code", read_only=True)
    code = serializers.CharField(source="room_code", read_only=True)
    building = serializers.CharField(source="building_name", read_only=True)
    lat = serializers.FloatField(source="latitude", read_only=True)
    lng = serializers.FloatField(source="longitude", read_only=True)

    class Meta:
        model = Destination
        fields = [
            "id", "node_id", "name", "code", "building", "category",
            "lat", "lng", "image", "description", "hours", "contact", "floor",
        ]


class BuildingSerializer(serializers.ModelSerializer):
    class Meta:
        model = Building
        fields = [
            "id", "code", "name", "zone", "floors", "description",
            "hours", "contact", "latitude", "longitude",
        ]


class NodeSerializer(serializers.ModelSerializer):
    building_code = serializers.CharField(source="building.code", read_only=True, default=None)

    class Meta:
        model = Node
        fields = [
            "id", "code", "name", "kind", "zone", "floor", "x", "y",
            "building", "building_code", "qr_code", "initial_heading",
            "notes", "is_active",
        ]


class EdgeSerializer(serializers.ModelSerializer):
    a_code = serializers.CharField(source="a.code", read_only=True)
    b_code = serializers.CharField(source="b.code", read_only=True)

    class Meta:
        model = Edge
        fields = ["id", "a", "b", "a_code", "b_code", "kind", "accessible", "distance_m", "blocked"]


class CheckpointSerializer(serializers.ModelSerializer):
    node_code = serializers.CharField(source="node.code", read_only=True)

    class Meta:
        model = Checkpoint
        fields = ["id", "node", "node_code", "label", "qr_payload", "placed_at", "is_printable"]


class CampusInfoSerializer(serializers.ModelSerializer):
    class Meta:
        model = CampusInfo
        fields = ["name", "short_name", "latitude", "longitude", "floor_plan", "pixels_to_meters"]
