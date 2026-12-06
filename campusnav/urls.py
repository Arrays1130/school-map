from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.generic.base import RedirectView
from django.views.static import serve
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from campus import views as campus_views

urlpatterns = [
    path("", campus_views.index, name="index"),
    path("favicon.ico", RedirectView.as_view(url="/static/images/ilink/logo.jpg", permanent=True)),
    path("admin/", admin.site.urls),
    path("api/", include("campus.urls")),
    # Compatibility fallback: serve assets/* directly from static directory
    re_path(r"^assets/(?P<path>.*)$", serve, {"document_root": settings.BASE_DIR / "static"}),
    re_path(r"^static/(?P<path>.*)$", serve, {"document_root": settings.BASE_DIR / "static"}),
]

if settings.DEBUG:
    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path(
            "api/docs/",
            SpectacularSwaggerView.as_view(url_name="schema"),
            name="swagger-ui",
        ),
    ]
