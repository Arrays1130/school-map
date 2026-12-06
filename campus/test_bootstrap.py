import json
from unittest.mock import patch

from django.test import RequestFactory, override_settings

from campus.views import index


@override_settings(STORAGES={"staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}})
def test_bootstrap_preserves_room_text_as_json():
    payload = {
        "campus_info": {"name": "i-Link"},
        "destinations": [{"name": "Library & Archive <East Wing>"}],
        "nodes": [],
        "edges": [],
    }
    with patch("campus.views._campus_data_payload", return_value=payload):
        response = index(RequestFactory().get("/"))
    html = response.content.decode()
    opening = '<script id="django-campus-data" type="application/json">'
    assert html.count(opening) == 1
    data = html.split(opening, 1)[1].split("</script>", 1)[0]
    assert "<" not in data and ">" not in data and "&" not in data
    assert json.loads(data) == payload
