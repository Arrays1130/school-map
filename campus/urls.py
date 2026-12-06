from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("buildings", views.BuildingViewSet, basename="building")
router.register("nodes", views.NodeViewSet, basename="node")
router.register("edges", views.EdgeViewSet, basename="edge")
router.register("checkpoints", views.CheckpointViewSet, basename="checkpoint")
router.register("destinations", views.DestinationViewSet, basename="destination")

urlpatterns = [
    path("", include(router.urls)),
    path("campus/", views.CampusDataView.as_view(), name="campus-data"),
    path("campus-info/", views.CampusInfoView.as_view(), name="campus-info"),
    path("campus.php", views.CampusDataView.as_view(), name="campus-php-compat"),
    path("graph/", views.GraphView.as_view(), name="graph"),
    path("route/", views.RouteView.as_view(), name="route"),
    path("health/", views.HealthView.as_view(), name="health"),
]
