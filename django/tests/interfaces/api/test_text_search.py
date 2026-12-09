import pytest

from interfaces.api.urls import api
from tests.core.sta.factories import ResultQualifierFactory

RESULT_QUALIFIERS_URL = "/api/ogc/collections/result-qualifiers/items"


def test_every_collection_declares_q_as_a_comma_separated_array():
    # OGC API - Features - Part 9 Req 1 B.
    paths = api.get_openapi_schema(path_prefix="/api/ogc/")["paths"]
    items_paths = {
        path: path_item["get"]
        for path, path_item in paths.items()
        if path.endswith("/items") and "get" in path_item
    }
    parameters = {
        path: parameter
        for path, operation in items_paths.items()
        for parameter in operation.get("parameters", [])
        if parameter["name"] == "q"
    }

    # Part 9 Req 3: every collection supports q.
    assert items_paths and set(parameters) == set(items_paths)
    for path, parameter in parameters.items():
        assert (parameter["style"], parameter["explode"]) == ("form", False), path
        schema = {key: parameter["schema"].get(key) for key in ("type", "items", "minItems")}
        assert schema == {"type": "array", "items": {"type": "string"}, "minItems": 1}, path


@pytest.mark.django_db
def test_q_accepts_repeated_terms(client):
    for name in ["Ocean salinity", "Water Level", "Lake Ice"]:
        ResultQualifierFactory(global_=True, name=name, description="")

    response = client.get(RESULT_QUALIFIERS_URL, {"q": ["ocean", "water level"]})

    assert response.status_code == 200
    assert {item["name"] for item in response.json()["data"]} == {"Ocean salinity", "Water Level"}
