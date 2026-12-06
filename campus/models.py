"""
Campus navigation domain models.

Coordinates are floor-plan pixels on `school_map.jpg` (y grows downward,
x grows rightward), matching Leaflet's L.CRS.Simple projection.
"""

from __future__ import annotations

from decimal import Decimal

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class Building(models.Model):
    class Zone(models.TextChoices):
        A = "A", "Zone A - Top Wing"
        B = "B", "Zone B - Top Left"
        C = "C", "Zone C - Bottom Left"
        D = "D", "Zone D - Mid Left"
        E = "E", "Zone E - Main Lobby & ComLabs"
        F = "F", "Zone F - Entrance & Library"
        JPDD = "JPDD", "JPDD Building"
        PATH = "PATH", "Walkway"

    code = models.CharField(max_length=16, unique=True)
    name = models.CharField(max_length=120)
    zone = models.CharField(max_length=8, choices=Zone.choices, blank=True, db_index=True)
    floors = models.PositiveSmallIntegerField(default=1)
    description = models.TextField(blank=True)
    hours = models.CharField(max_length=120, blank=True)
    contact = models.CharField(max_length=120, blank=True)
    latitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    longitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    photo = models.ImageField(upload_to="buildings/", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return f"{self.code} - {self.name}"


class Node(models.Model):
    """A routable point: room entrance, hallway junction, stairs or QR checkpoint."""

    class Kind(models.TextChoices):
        ROOM = "room", "Room"
        HALLWAY = "hallway", "Hallway"
        CHECKPOINT = "checkpoint", "QR checkpoint"
        STAIRS = "stairs", "Stairs"

    code = models.CharField(max_length=64, unique=True, help_text="Stable slug, e.g. comlab_1")
    name = models.CharField(max_length=120)
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.ROOM)
    zone = models.CharField(max_length=8, blank=True, db_index=True)
    floor = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(20)])
    x = models.FloatField(help_text="Floor-plan pixel X (rightwards)")
    y = models.FloatField(help_text="Floor-plan pixel Y (downwards)")
    building = models.ForeignKey(Building, on_delete=models.SET_NULL, null=True, blank=True, related_name="nodes")
    qr_code = models.CharField(max_length=64, blank=True, db_index=True)
    initial_heading = models.FloatField(null=True, blank=True, help_text="Compass heading in degrees at this checkpoint")
    notes = models.CharField(max_length=200, blank=True)
    is_active = models.BooleanField(default=True, help_text="Inactive nodes are excluded from routing")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["zone", "floor", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["qr_code"],
                condition=models.Q(qr_code__gt=""),
                name="unique_nonempty_qr_code",
            )
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"

    @property
    def is_destination(self) -> bool:
        return self.kind in {self.Kind.ROOM, self.Kind.CHECKPOINT, self.Kind.STAIRS}


class Edge(models.Model):
    """Undirected walkway segment between two nodes."""

    class Kind(models.TextChoices):
        WALKWAY = "walkway", "Walkway"
        STAIRS = "stairs", "Stairs"
        RAMP = "ramp", "Ramp"
        DOOR = "door", "Doorway"

    a = models.ForeignKey(Node, on_delete=models.CASCADE, related_name="edges_from")
    b = models.ForeignKey(Node, on_delete=models.CASCADE, related_name="edges_to")
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.WALKWAY)
    accessible = models.BooleanField(default=True, help_text="Wheelchair / stroller friendly")
    distance_m = models.FloatField(null=True, blank=True, help_text="Leave blank to derive from pixel distance")
    blocked = models.BooleanField(default=False, help_text="Temporarily closed segment")

    class Meta:
        ordering = ["a__code", "b__code"]
        constraints = [
            models.UniqueConstraint(fields=["a", "b"], name="unique_edge_pair"),
            models.CheckConstraint(condition=~models.Q(a=models.F("b")), name="edge_no_self_loop"),
        ]

    def __str__(self) -> str:
        return f"{self.a.code} <-> {self.b.code}"

    def save(self, *args, **kwargs):
        # Normalise direction so (a, b) and (b, a) cannot both exist.
        if self.a_id and self.b_id and self.a_id > self.b_id:
            self.a_id, self.b_id = self.b_id, self.a_id
        super().save(*args, **kwargs)


class Checkpoint(models.Model):
    """Physical QR sticker placed somewhere on campus."""

    node = models.OneToOneField(Node, on_delete=models.CASCADE, related_name="checkpoint")
    label = models.CharField(max_length=120)
    qr_payload = models.CharField(max_length=64, unique=True, help_text="Text encoded in the sticker")
    placed_at = models.DateField(null=True, blank=True)
    is_printable = models.BooleanField(default=True)

    class Meta:
        ordering = ["label"]

    def __str__(self) -> str:
        return f"{self.label} -> {self.qr_payload}"


class CampusInfo(models.Model):
    """Single-row campus metadata used by the UI header and map setup."""

    name = models.CharField(max_length=160)
    short_name = models.CharField(max_length=80, blank=True)
    latitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    longitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    floor_plan = models.CharField(
        max_length=200,
        default="img/school_map.jpg",
        help_text="Path under STATIC_URL",
    )
    pixels_to_meters = models.FloatField(default=0.18)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Campus information"
        verbose_name_plural = "Campus information"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        self.pk = 1  # singleton
        super().save(*args, **kwargs)

    @classmethod
    def load(cls) -> "CampusInfo | None":
        return cls.objects.first()

    @property
    def geo_point(self) -> tuple[Decimal, Decimal] | None:
        if self.latitude is None or self.longitude is None:
            return None
        return self.latitude, self.longitude


class Category(models.Model):
    """Destination categories for filtering."""
    slug = models.CharField(max_length=50, unique=True)
    name = models.CharField(max_length=100)
    icon = models.CharField(max_length=50, default="fa-building")
    color = models.CharField(max_length=20, default="#22c55e")

    class Meta:
        ordering = ["id"]
        verbose_name_plural = "Categories"

    def __str__(self) -> str:
        return self.name


class Destination(models.Model):
    """Campus destination point (Office, Room, Facility, Lab)."""
    code = models.CharField(max_length=64, unique=True)
    node_id = models.CharField(max_length=64, default="n_business_office")
    name = models.CharField(max_length=150)
    room_code = models.CharField(max_length=30, blank=True)
    building_name = models.CharField(max_length=100, blank=True)
    category = models.CharField(max_length=50, default="offices", db_index=True)
    latitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    longitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    image = models.CharField(max_length=255, default="assets/images/ilink/bld_e.jpg")
    description = models.TextField(blank=True)
    hours = models.CharField(max_length=100, blank=True)
    contact = models.CharField(max_length=150, blank=True)
    floor = models.PositiveSmallIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"

