import re
from datetime import datetime
from urllib.parse import quote, urlsplit

import csvw
import orjson
import pytest

from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils.module_loading import import_string

from core.sta.models import Datastream, MonitoringSite, Unit
from interfaces.api.collections import COLLECTIONS
from interfaces.api.formats.csv import item_columns
from interfaces.api.formats.csvw import ID_COLUMN_COLLECTION_OVERRIDES, ID_COLUMN_COLLECTIONS
from interfaces.api.formats.profiles import PROFILES
from interfaces.api.http.links import with_format
from tests.core.iam.factories import UserFactory, WorkspaceFactory
from tests.core.sta.factories import DatastreamFactory, MonitoringSiteFactory, ObservationFactory, UnitFactory
from tests.interfaces.api.helpers import BASE_URL

pytestmark = [pytest.mark.django_db, pytest.mark.usefixtures("proxy_base_url")]

# f=csvw returns CSVW metadata describing the plain CSV the same request returns with f=csv, which links to it with
# rel="describedby". Annotated CSV isn't described.

COLLECTIONS_PATH = "/api/ogc/collections"
UNITS_PATH = f"{COLLECTIONS_PATH}/units/items"
DATASTREAMS_PATH = f"{COLLECTIONS_PATH}/datastreams/items"
OBSERVATIONS_PATH = f"{COLLECTIONS_PATH}/observations/items"
CSVW_MEDIA_TYPE = "application/csvm+json"
ANNOTATED = PROFILES["annotated"].uri
ROW = PROFILES["row"].uri


def _links(response) -> dict[str, str]:
    return {rel: href for href, rel in re.findall(r'<([^>]*)>; rel="([^"]+)"', response.get("Link", ""))}


def _get(client, url):
    """GETs an absolute API URL with the test client, keeping its query string as it is."""

    parts = urlsplit(url)

    return client.get(f"{parts.path}?{parts.query}")


def _metadata_of(client, csv_response) -> dict:
    response = _get(client, _links(csv_response)["describedby"])
    assert response.status_code == 200
    assert response["Content-Type"].startswith(CSVW_MEDIA_TYPE)

    return orjson.loads(response.content)


def _read(tmp_path, metadata: dict, csv_response) -> list[dict]:
    """
    Reads a CSV response with its metadata through a CSVW processor, from local files: the metadata's url names the
    CSV on the API, which the processor can't fetch from the test client.
    """

    (tmp_path / "table.csv").write_bytes(csv_response.content)
    (tmp_path / "table-metadata.json").write_bytes(orjson.dumps({**metadata, "url": "table.csv"}))

    processor = csvw.CSVW(str(tmp_path / "table-metadata.json"), validate=True)
    assert processor.is_valid, processor.warnings
    header = csv_response.content.decode().split("\r\n", 1)[0].split(",")
    assert header == [column["titles"] for column in metadata["tableSchema"]["columns"]]

    return list(processor.tables[0].iterdicts(strict=True))


def _datastream(**kwargs) -> Datastream:
    return DatastreamFactory(monitoring_site=MonitoringSiteFactory(workspace=WorkspaceFactory()), **kwargs)


@pytest.mark.parametrize("collection", COLLECTIONS, ids=lambda c: c.id)
def test_metadata_describes_each_collections_csv(client, tmp_path, collection):
    client.force_login(UserFactory())
    csv_response = client.get(f"{COLLECTIONS_PATH}/{collection.id}/items", {"f": "csv"})
    assert csv_response.status_code == 200

    metadata = _metadata_of(client, csv_response)

    assert metadata["url"] == f"{BASE_URL}{COLLECTIONS_PATH}/{collection.id}/items?f=csv"
    assert [column["name"] for column in metadata["tableSchema"]["columns"]] == list(
        item_columns(collection.item_schema)
    )
    _read(tmp_path, metadata, csv_response)


def test_observations_parse_with_their_types_and_no_data_value(client, tmp_path):
    datastream = _datastream()
    ObservationFactory(datastream=datastream, result=1.5)
    ObservationFactory(datastream=datastream, result=datastream.no_data_value)
    csv_response = client.get(OBSERVATIONS_PATH, {"f": "csv", "datastreamId": str(datastream.id)})

    rows = _read(tmp_path, _metadata_of(client, csv_response), csv_response)

    assert sorted((row["result"] for row in rows), key=lambda result: result is not None) == [None, 1.5]
    assert all(isinstance(row["phenomenonTime"], datetime) for row in rows)
    assert all(row["resultQualifiers"] == [] for row in rows)


def test_monitoring_sites_parse_json_cells_and_numbers(client, tmp_path):
    site = MonitoringSiteFactory(workspace=WorkspaceFactory(), latitude=41.7, longitude=-111.8)
    MonitoringSite.objects.filter(pk=site.pk).update(tags={"basin": "Logan"})
    csv_response = client.get(f"{COLLECTIONS_PATH}/monitoring-sites/items", {"f": "csv"})

    [row] = _read(tmp_path, _metadata_of(client, csv_response), csv_response)

    assert row["latitude"] == 41.7
    assert row["tags"] == {"basin": "Logan"}
    assert row["isPrivate"] is False


def test_a_datastream_with_an_empty_name_is_valid(client, tmp_path):
    datastream = _datastream()
    Datastream.objects.filter(pk=datastream.pk).update(name="")
    csv_response = client.get(f"{DATASTREAMS_PATH}/{datastream.id}", {"f": "csv"})

    [row] = _read(tmp_path, _metadata_of(client, csv_response), csv_response)

    assert row["name"] is None


def test_url_matches_the_csv_url_on_every_page(client):
    datastream = _datastream()
    for _ in range(3):
        ObservationFactory(datastream=datastream)
    first = client.get(OBSERVATIONS_PATH, {"f": "csv", "datastreamId": str(datastream.id), "limit": 2})
    second = _get(client, _links(first)["next"])

    for page in (first, second):
        assert _metadata_of(client, page)["url"] == _links(page)["self"]


def test_url_keeps_a_percent_encoded_json_only_profile(client):
    query = f"datastreamId={_datastream().id}&profile={quote(ROW, safe='')}&f=csv"
    csv_response = client.get(f"{OBSERVATIONS_PATH}?{query}")

    assert _metadata_of(client, csv_response)["url"] == f"{BASE_URL}{OBSERVATIONS_PATH}?{query}"


def test_the_annotated_profile_is_left_out_of_the_metadata(client):
    unit = UnitFactory(global_=True)

    response = client.get(f"{UNITS_PATH}/{unit.id}?f=csvw&profile={quote(ANNOTATED, safe='')}&properties=id,name")

    metadata = orjson.loads(response.content)
    assert metadata["url"] == f"{BASE_URL}{UNITS_PATH}/{unit.id}?f=csv&properties=id,name"
    assert [column["titles"] for column in metadata["tableSchema"]["columns"]] == ["id", "name"]


def test_only_plain_csv_links_to_metadata(client):
    unit = UnitFactory(global_=True)
    item = f"{UNITS_PATH}/{unit.id}"

    plain_item = client.get(item, {"f": "csv"})
    annotated = client.get(UNITS_PATH, {"f": "csv", "profile": ANNOTATED})
    json_links = client.get(UNITS_PATH).json()["links"]
    geojson_links = client.get(f"{COLLECTIONS_PATH}/monitoring-sites/items", {"f": "geojson"}).json()["links"]

    assert _links(plain_item)["describedby"] == f"{BASE_URL}{item}?f=csvw"
    assert "describedby" not in _links(annotated)
    assert not [link for link in json_links + geojson_links if link["rel"] == "describedby"]


def test_csvw_is_never_an_alternate_or_items_link(client):
    csv_types = re.findall(r'rel="(\w+)"; type="([^"]+)"', client.get(UNITS_PATH, {"f": "csv"})["Link"])
    json_links = client.get(UNITS_PATH).json()["links"]
    collection_links = client.get(f"{COLLECTIONS_PATH}/units").json()["links"]

    assert [rel for rel, media_type in csv_types if media_type == CSVW_MEDIA_TYPE] == ["describedby"]
    assert CSVW_MEDIA_TYPE not in [link.get("type") for link in json_links + collection_links]


def test_csvw_reads_no_items_and_resolves_no_includes(client):
    datastream = _datastream()
    ObservationFactory(datastream=datastream)
    params = {"f": "csvw", "datastreamId": str(datastream.id)}

    with CaptureQueriesContext(connection) as plain:
        client.get(OBSERVATIONS_PATH, params)
    with CaptureQueriesContext(connection) as with_include:
        response = client.get(OBSERVATIONS_PATH, {**params, "include": "datastream.unit"})

    assert response.status_code == 200
    assert len(with_include) == len(plain)
    assert not [query for query in plain.captured_queries if re.search(r'"sta_observation"\."result"', query["sql"])]


def test_bad_parameters_and_unviewable_items_fail_as_they_do_for_csv(client):
    private = _datastream(private=True)

    assert client.get(UNITS_PATH, {"f": "csvw", "limit": "many"}).status_code == 400
    assert client.get(UNITS_PATH, {"f": "csvw", "limit": "-1"}).status_code == 400
    assert client.get(UNITS_PATH, {"f": "csvw", "unknown": "1"}).status_code == 400
    assert client.get(f"{DATASTREAMS_PATH}/{private.id}", {"f": "csvw"}).status_code == 404


def test_metadata_describes_a_single_datastream(client):
    datastream = _datastream()
    MonitoringSite.objects.filter(pk=datastream.monitoring_site_id).update(data_disclaimer="Provisional data.")
    Unit.objects.filter(pk=datastream.unit_id).update(definition="http://qudt.org/vocab/unit/M3-PER-SEC")

    metadata = orjson.loads(client.get(OBSERVATIONS_PATH, {"f": "csvw", "datastreamId": str(datastream.id)}).content)

    result = next(column for column in metadata["tableSchema"]["columns"] if column["name"] == "result")
    assert metadata["dc:title"] == datastream.name
    assert metadata["dc:description"] == datastream.description
    assert metadata["dc:publisher"] == datastream.monitoring_site.workspace.name
    assert metadata["dc:rights"] == "Provisional data."
    site = MonitoringSite.objects.get(pk=datastream.monitoring_site_id)
    assert metadata["dc:spatial"] == {
        "@id": f"{BASE_URL}{COLLECTIONS_PATH}/monitoring-sites/items/{site.id}",
        "@type": "schema:Place",
        "schema:name": site.name,
        "schema:identifier": site.code,
        **({"schema:description": site.description} if site.description else {}),
        "schema:geo": {
            "@type": "schema:GeoCoordinates",
            "schema:latitude": float(site.latitude),
            "schema:longitude": float(site.longitude),
            **({"schema:elevation": float(site.elevation_m)} if site.elevation_m is not None else {}),
        },
    }
    assert result["null"] == ["", "-9999.0"]
    assert result["schema:unitCode"] == {"@id": "http://qudt.org/vocab/unit/M3-PER-SEC"}
    assert "required" not in result


@pytest.mark.parametrize("private", [False, True], ids=["several datastreams", "private datastream"])
def test_metadata_without_one_viewable_datastream_describes_only_the_columns(client, private):
    datastream = _datastream(private=private)
    ids = [str(datastream.id)] if private else [str(datastream.id), str(_datastream().id)]

    metadata = orjson.loads(client.get(OBSERVATIONS_PATH, {"f": "csvw", "datastreamId": ids}).content)

    result = next(column for column in metadata["tableSchema"]["columns"] if column["name"] == "result")
    assert metadata["dc:title"] == "Observations"
    assert not [key for key in metadata if key.startswith("dc:") and key != "dc:title"]
    assert "null" not in result


def test_id_columns_link_to_their_items(client):
    metadata = orjson.loads(client.get(DATASTREAMS_PATH, {"f": "csvw"}).content)

    columns = {column["name"]: column for column in metadata["tableSchema"]["columns"]}
    assert columns["zUnitId"]["valueUrl"] == f"{BASE_URL}{COLLECTIONS_PATH}/units/items/{{zUnitId}}"
    assert metadata["tableSchema"]["aboutUrl"] == f"{BASE_URL}{DATASTREAMS_PATH}/{{id}}"


def test_property_url_is_the_collections_not_the_pages(client):
    metadata = orjson.loads(client.get(UNITS_PATH, {"f": "csvw", "limit": 1, "offset": 1}).content)

    assert metadata["tableSchema"]["propertyUrl"] == f"{BASE_URL}{COLLECTIONS_PATH}/units#{{_name}}"


@pytest.mark.parametrize("collection", COLLECTIONS, ids=lambda c: c.id)
def test_every_id_column_names_a_collection(collection):
    collection_ids = {c.id for c in COLLECTIONS}
    properties = import_string(collection.item_schema).model_json_schema(by_alias=True)["properties"]

    for name in properties:
        if name != "id" and name.endswith("Id"):
            related = ID_COLUMN_COLLECTION_OVERRIDES.get((collection.id, name)) or ID_COLUMN_COLLECTIONS.get(name)
            assert related in collection_ids, f"{collection.id}.{name}"


@pytest.mark.parametrize(
    "query, drop, expected",
    [
        ("a=1&f=csvw&b=2", (), "a=1&f=csv&b=2"),
        ("a=%2F1", (), "a=%2F1&f=csv"),
        ("f=csvw&profile=x%2Cy&profile=y", ("y",), "f=csv&profile=x"),
        ("f=csvw&profile=x%2Fz", ("y",), "f=csv&profile=x%2Fz"),
    ],
)
def test_with_format_keeps_the_rest_of_the_query(query, drop, expected):
    assert with_format(query, "csv", drop) == expected


def test_openapi_documents_csvw(client):
    paths = client.get("/api/ogc/openapi.json").json()["paths"]
    units = next(item for path, item in paths.items() if path.endswith("/units/items"))

    assert CSVW_MEDIA_TYPE in units["get"]["responses"]["200"]["content"]
    assert "csvw" in next(p for p in units["get"]["parameters"] if p["name"] == "f")["schema"]["enum"]


def test_openapi_describes_each_f_value(client):
    paths = client.get("/api/ogc/openapi.json").json()["paths"]
    sites = next(item for path, item in paths.items() if path.endswith("/monitoring-sites/items"))

    description = next(p for p in sites["get"]["parameters"] if p["name"] == "f")["description"]

    lines = [line for line in description.splitlines() if line.startswith("- ")]
    assert [line.split("`")[1] for line in lines] == ["json", "geojson", "csv", "csvw"]
    assert "- `csvw` (`application/csvm+json`): CSVW metadata describing the plain CSV" in description
