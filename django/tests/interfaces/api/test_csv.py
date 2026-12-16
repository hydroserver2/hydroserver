import csv
import io
import re
from datetime import datetime, timezone
from urllib.parse import urlsplit

import pytest

from django.db import connection
from django.test.utils import CaptureQueriesContext

from core.sta.models import Method
from interfaces.api.collections import COLLECTIONS
from interfaces.api.formats.csv import cell, item_columns
from interfaces.api.formats.profiles import PROFILES
from tests.core.iam.factories import WorkspaceFactory
from tests.core.sta.factories import DatastreamFactory, MonitoringSiteFactory, ObservationFactory, UnitFactory
from tests.interfaces.api.helpers import query_values

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("proxy_base_url")]

# Every collection serves its items and items as CSV (f=csv or Accept: text/csv), with links in the Link header.
# Under the annotated profile, # comment lines before the header row describe the included resources.

COLLECTIONS_PATH = "/api/ogc/collections"
UNITS_PATH = f"{COLLECTIONS_PATH}/units/items"
OBSERVATIONS_PATH = f"{COLLECTIONS_PATH}/observations/items"
CSV_CONTENT_TYPE = "text/csv; charset=utf-8; header=present"
ANNOTATED = PROFILES["annotated"].uri


def _parse(response) -> tuple[list[str], list[list[str]]]:
    """A CSV response's comment lines, then its rows."""

    lines = response.content.decode().split("\r\n")
    header = next(i for i, line in enumerate(lines) if not line.startswith("#"))

    return lines[:header], list(csv.reader(io.StringIO("\r\n".join(lines[header:]))))


def _links(response) -> dict[str, str]:
    return {rel: href for href, rel in re.findall(r'<([^>]*)>; rel="([^"]+)"', response["Link"])}


def _datastream_with_observations(count):
    datastream = DatastreamFactory(monitoring_site=MonitoringSiteFactory(workspace=WorkspaceFactory()))
    for _ in range(count):
        ObservationFactory(datastream=datastream)

    return datastream


def test_accept_selects_csv_for_an_item(client):
    unit = UnitFactory(global_=True, name='Liter, "US"\nliquid')

    response = client.get(f"{UNITS_PATH}/{unit.id}", headers={"Accept": "text/csv"})

    comments, rows = _parse(response)
    assert response["Content-Disposition"] == f'inline; filename="units-{unit.id}.csv"'
    assert comments == []
    assert rows[1][:2] == [str(unit.id), 'Liter, "US"\nliquid']
    assert set(_links(response)) == {"self", "alternate", "describedby", "collection"}


def test_pages_link_in_the_header_and_properties_narrow_the_columns(client):
    UnitFactory(global_=True, name="#3 Well")
    UnitFactory(global_=True, name="#4 Well")

    response = client.get(UNITS_PATH, {"f": "csv", "properties": "name", "sortby": "name", "limit": 1})

    assert response["Content-Type"] == CSV_CONTENT_TYPE
    assert response["Content-Disposition"] == 'inline; filename="units.csv"'
    assert response.content == b'name\r\n"#3 Well"\r\n'
    links = _links(response)
    assert set(links) == {"self", "alternate", "describedby", "next"}
    assert query_values(links["next"])["f"] == "csv"
    assert query_values(links["alternate"])["f"] == "json"


@pytest.mark.parametrize(
    "value, encoded",
    [
        (None, ""),
        (True, "true"),
        (datetime(2024, 1, 2, 3, 4, 5, tzinfo=timezone.utc), "2024-01-02T03:04:05+00:00"),
        (["A", "B"], "A;B"),
        ({"key": "value"}, '{"key":"value"}'),
        ([{"key": 1}], '[{"key":1}]'),
    ],
)
def test_cells_encode_values(value, encoded):
    assert cell(value) == encoded


def test_plain_csv_ignores_include(client):
    datastream = _datastream_with_observations(2)
    params = {"f": "csv", "datastreamId": str(datastream.id)}

    with CaptureQueriesContext(connection) as plain:
        client.get(OBSERVATIONS_PATH, params)
    with CaptureQueriesContext(connection) as with_include:
        response = client.get(OBSERVATIONS_PATH, {**params, "include": "datastream.unit"})

    assert len(with_include) == len(plain)
    assert _parse(response)[0] == []
    assert "profile" not in _links(response)


def test_annotated_csv_comments_the_included_resources_on_every_page(client):
    datastream = _datastream_with_observations(2)
    Method.objects.filter(pk=datastream.method_id).update(description="Line one\nLine two")
    params = {
        "f": "csv",
        "profile": ANNOTATED,
        "datastreamId": str(datastream.id),
        "include": "datastream.unit,workspace,datastream.method",
        "limit": 1,
    }

    response = client.get(OBSERVATIONS_PATH, params)

    comments, rows = _parse(response)
    assert comments[0] == comments[-1] == "# " + "=" * 77
    assert comments[1].startswith("# Generated on: ")
    assert comments[2].startswith("# Output date/time values are in UTC")
    sections = [comments[i - 1][2:].split(":")[0] for i, line in enumerate(comments) if line == "# " + "-" * 37]
    assert sections == ["Datastream", "Unit", "Method", "Workspace"]
    assert not any(line.startswith(("# Method ID:", "# Unit ID:", "# Workspace ID:")) for line in comments)
    assert f"# ID: {datastream.method_id}" in comments
    assert comments[comments.index("# Description: Line one") + 1] == "#   Line two"
    assert len(rows) == 2
    links = _links(response)
    assert links["profile"] == ANNOTATED

    parts = urlsplit(links["next"])
    assert _parse(client.get(f"{parts.path}?{parts.query}"))[0][2:] == comments[2:]


def test_annotated_csv_of_an_item_without_include_has_only_the_preamble(client):
    unit = UnitFactory(global_=True)

    response = client.get(f"{UNITS_PATH}/{unit.id}", {"f": "csv", "profile": ANNOTATED})

    assert len(_parse(response)[0]) == 4
    assert _links(response)["profile"] == ANNOTATED


def test_annotated_csv_heads_columns_with_titles(client):
    datastream = _datastream_with_observations(1)
    params = {"f": "csv", "datastreamId": str(datastream.id), "properties": "phenomenonTime,result,resultQualifiers"}

    plain = _parse(client.get(OBSERVATIONS_PATH, params))[1][0]
    annotated = _parse(client.get(OBSERVATIONS_PATH, {**params, "profile": ANNOTATED}))[1][0]

    assert plain == ["phenomenonTime", "result", "resultQualifiers"]
    assert annotated == ["Phenomenon Time", "Result", "Result Qualifiers"]


def test_annotated_csv_of_an_item_heads_columns_with_explicit_titles(client):
    site = MonitoringSiteFactory(workspace=WorkspaceFactory())
    path = f"{COLLECTIONS_PATH}/monitoring-sites/items/{site.id}"

    header = _parse(client.get(path, {"f": "csv", "profile": ANNOTATED}))[1][0]

    assert header[0] == "ID"
    assert {"Elevation (m)", "State/Province", "County/District"} <= set(header)


@pytest.mark.parametrize("collection", [c for c in COLLECTIONS if c.item_schema], ids=lambda c: c.id)
def test_column_titles_are_unique_in_each_collection(collection):
    titles = list(item_columns(collection.item_schema).values())

    assert len(set(titles)) == len(titles)


def test_openapi_documents_csv_and_deprecates_the_datastream_export(client):
    paths = client.get("/api/ogc/openapi.json").json()["paths"]
    units = next(item for path, item in paths.items() if path.endswith("/units/items/{unit_id}"))
    export = next(item for path, item in paths.items() if path.endswith("/datastreams/items/{datastream_id}/csv"))

    content = units["get"]["responses"]["200"]["content"]["text/csv"]
    assert content["schema"] == {"type": "string"}
    assert content["example"].startswith("id,name,")
    assert export["get"]["deprecated"] is True
