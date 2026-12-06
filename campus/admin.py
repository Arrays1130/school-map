from django.contrib import admin
from django.utils.html import format_html

from .models import Building, CampusInfo, Checkpoint, Edge, Node


class NodeInline(admin.TabularInline):
    model = Node
    extra = 0
    fields = ("code", "name", "kind", "floor", "x", "y", "qr_code", "is_active")
    show_change_link = True


@admin.register(Building)
class BuildingAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "zone", "floors", "node_count")
    list_filter = ("zone",)
    search_fields = ("code", "name", "description")
    inlines = [NodeInline]

    @admin.display(description="Nodes")
    def node_count(self, obj: Building) -> int:
        return obj.nodes.count()


class OutgoingEdgeInline(admin.TabularInline):
    model = Edge
    fk_name = "a"
    extra = 0
    autocomplete_fields = ("a", "b")
    fields = ("a", "b", "kind", "accessible", "distance_m", "blocked")


@admin.register(Node)
class NodeAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "kind", "zone", "floor", "coords", "qr_code", "is_active")
    list_filter = ("kind", "zone", "floor", "is_active")
    search_fields = ("code", "name", "qr_code")
    autocomplete_fields = ("building",)
    inlines = [OutgoingEdgeInline]
    list_select_related = ("building",)
    actions = ("mark_active", "mark_inactive")

    @admin.display(description="Y, X")
    def coords(self, obj: Node) -> str:
        return f"{obj.y:.0f}, {obj.x:.0f}"

    @admin.action(description="Mark selected nodes as active")
    def mark_active(self, request, queryset):
        updated = queryset.update(is_active=True)
        self.message_user(request, f"{updated} node(s) activated.")

    @admin.action(description="Mark selected nodes as inactive")
    def mark_inactive(self, request, queryset):
        updated = queryset.update(is_active=False)
        self.message_user(request, f"{updated} node(s) deactivated.")


@admin.register(Edge)
class EdgeAdmin(admin.ModelAdmin):
    list_display = ("a", "b", "kind", "accessible", "distance_m", "blocked", "pixel_distance")
    list_filter = ("kind", "accessible", "blocked")
    search_fields = ("a__code", "a__name", "b__code", "b__name")
    autocomplete_fields = ("a", "b")
    list_select_related = ("a", "b")

    @admin.display(description="Pixels")
    def pixel_distance(self, obj: Edge) -> str:
        return f"{obj.a.x - obj.b.x:+.0f}, {obj.a.y - obj.b.y:+.0f}"


@admin.register(Checkpoint)
class CheckpointAdmin(admin.ModelAdmin):
    list_display = ("label", "qr_payload", "node", "placed_at", "is_printable")
    search_fields = ("label", "qr_payload", "node__name")
    autocomplete_fields = ("node",)


@admin.register(CampusInfo)
class CampusInfoAdmin(admin.ModelAdmin):
    list_display = ("name", "short_name", "floor_plan", "pixels_to_meters", "updated_at")
    fieldsets = (
        ("Identity", {"fields": ("name", "short_name")}),
        ("Geolocation", {"fields": ("latitude", "longitude")}),
        ("Map", {"fields": ("floor_plan", "pixels_to_meters")}),
    )

    def has_add_permission(self, request):
        return not CampusInfo.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.display(description="Preview")
    def preview(self, obj: CampusInfo):
        return format_html('<img src="/static/{}" style="max-height:120px">', obj.floor_plan)
