import uuid
from typing import Any, Optional

import orjson

from interfaces.api.collections import CollectionDefinition
from interfaces.api.formats.base import DocumentKind, EncodeContext, Format
from interfaces.api.formats.csv import cell, item_columns, item_json_schema
from interfaces.api.formats.document import ResponseDocument
from interfaces.api.formats.geojson.encoder import requested_properties
from interfaces.api.formats.profiles import collection_profiles

CSVW_CONTEXT = "http://www.w3.org/ns/csvw"
UUID_PATTERN = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
LIST_SEPARATOR = ";"

# The collection whose items an ID column names, by column name. CSVW foreign keys only reach tables of the same
# table group, so ID columns link to the related item with a valueUrl template instead.
ID_COLUMN_COLLECTIONS: dict[str, str] = {
    "workspaceId": "workspaces",
    "collaboratorRoleId": "roles",
    "monitoringSiteId": "monitoring-sites",
    "methodId": "methods",
    "observedPropertyId": "observed-properties",
    "processingLevelId": "processing-levels",
    "unitId": "units",
    "zUnitId": "units",
    "datastreamId": "datastreams",
    "targetDatastreamId": "datastreams",
    "outputDatastreamId": "datastreams",
    "managedDatastreamId": "datastreams",
    "sourceDatastreamId": "datastreams",
    "dataConnectionId": "etl-data-connections",
    "etlTaskId": "etl-tasks",
    "ratingCurveId": "data-product-rating-curves",
}

# ID columns whose name means a different collection in some collections, by (collection, column).
ID_COLUMN_COLLECTION_OVERRIDES: dict[tuple[str, str], str] = {
    ("data-product-transformations", "taskId"): "data-product-tasks",
    ("monitoring-rules", "taskId"): "monitoring-tasks",
}

# Only what differs from CSVW's default dialect.
DIALECT = {"commentPrefix": "#", "lineTerminators": ["\r\n"], "trim": False}


class CSVWFormat(Format):
    """
    CSVW metadata (W3C Metadata Vocabulary for Tabular Data) of plain CSV, which links to it with rel="describedby".
    For observations filtered to one datastream the user can view, it also describes the datastream and gives its
    no-data value. Annotated CSV isn't described: an annotated profile in the request is left out of url.
    """

    key = "csvw"
    media_type = "application/csvm+json"
    description = (
        "CSVW metadata describing the plain CSV that f=csv returns for the same request: its columns, datatypes and "
        "dialect. Not the items themselves."
    )
    describes = "csv"

    def render(self, data: Any, context: EncodeContext) -> bytes:
        from interfaces.api.http.links import build_absolute_url, with_format  # The links import the formats.

        request, collection = context.request, context.collection
        is_item = ResponseDocument.from_json(data).is_item
        csv_profiles = [profile.uri for profile in collection_profiles(collection, self.describes, item=is_item)]
        url = build_absolute_url(
            request.path_info, with_format(request.META.get("QUERY_STRING", ""), self.describes, csv_profiles)
        )

        requested = requested_properties(request)
        names = [name for name in item_columns(collection.item_schema) if requested is None or name in requested]
        columns = [column_description(collection, name) for name in names]
        # Columns inherit a property URL of the collection rather than one of the CSV URL, so RDF of different pages
        # and filters names the same properties.
        table_schema: dict[str, Any] = {"columns": columns, "propertyUrl": collection_url(collection.id) + "#{_name}"}
        if "id" in names:
            table_schema["primaryKey"] = "id"
            table_schema["aboutUrl"] = items_url(collection.id) + "{id}"

        table: dict[str, Any] = {
            "@context": CSVW_CONTEXT,
            "url": url,
            "dc:title": collection.title,
            "dialect": DIALECT,
            "tableSchema": table_schema,
        }

        if collection.id == "observations" and not is_item:
            datastream = single_datastream(request)
            if datastream is not None:
                describe_datastream(table, columns, datastream)

        return orjson.dumps(table)

    def document_content(self, collection: CollectionDefinition, kind: DocumentKind) -> Optional[dict]:
        return {
            "schema": {
                "type": "object",
                "description": (
                    "CSVW metadata (W3C Metadata Vocabulary for Tabular Data) describing the plain CSV the same "
                    "request returns with f=csv. Plain CSV responses link to it with rel=\"describedby\"."
                ),
            }
        }


def collection_url(collection_id: str) -> str:
    from interfaces.api.http.links import build_api_url  # The links import the formats.

    return build_api_url(f"collections/{collection_id}")


def items_url(collection_id: str) -> str:
    """The URL of a collection's items, ending in a slash for an item ID."""

    return collection_url(collection_id) + "/items/"


def column_description(collection: CollectionDefinition, name: str) -> dict:
    """A CSVW column description of one of a collection's CSV columns, by its API name."""

    item_schema = item_json_schema(collection.item_schema)
    definitions = item_schema.get("$defs", {})
    schema, nullable = non_null(item_schema["properties"][name])
    datatype, separator = column_datatype(schema, definitions)

    column: dict[str, Any] = {"name": name, "titles": name, "datatype": datatype}
    if separator is not None:
        column["separator"] = separator
    if not nullable and separator is None and never_empty(schema, definitions):
        column["required"] = True

    related = ID_COLUMN_COLLECTION_OVERRIDES.get((collection.id, name)) or ID_COLUMN_COLLECTIONS.get(name)
    if related is not None:
        column["valueUrl"] = items_url(related) + "{" + name + "}"

    return column


def non_null(schema: dict) -> tuple[dict, bool]:
    """A property's schema without its null branch, and whether it had one."""

    branches = schema.get("anyOf")
    if branches is None:
        return schema, schema.get("type") == "null"

    others = [branch for branch in branches if branch.get("type") != "null"]

    return (others[0] if len(others) == 1 else {"anyOf": others}), len(others) < len(branches)


def resolve(schema: dict, definitions: dict) -> dict:
    """A schema with a reference to a definition replaced by the definition."""

    if "$ref" in schema:
        return definitions.get(schema["$ref"].rsplit("/", 1)[1], {})

    return schema


def column_datatype(schema: dict, definitions: dict) -> tuple[Any, Optional[str]]:
    """
    The CSVW datatype of a column's cells, encoded as the CSV format's cell() encodes them, and the separator of a
    list of single values. Objects, lists of objects and anything else that isn't one scalar type are JSON text.
    """

    schema = resolve(schema, definitions)

    if schema.get("type") == "array":
        items = resolve(schema.get("items", {}), definitions)
        datatype = scalar_datatype(items)
        return (datatype, LIST_SEPARATOR) if datatype is not None else ("json", None)

    return scalar_datatype(schema) or "json", None


def scalar_datatype(schema: dict) -> Any:
    """The CSVW datatype of a scalar schema, or None if it isn't one."""

    match schema.get("type"), schema.get("format"):
        case "string", "uuid":
            return {"base": "string", "format": UUID_PATTERN}
        case "string", "date-time":
            return "dateTime"
        case "string", "date":
            return "date"
        case "string", _:
            return "string"
        case "number", _:
            return "double"
        case "integer", _:
            return "integer"
        case "boolean", _:
            return "boolean"

    return None


def never_empty(schema: dict, definitions: dict) -> bool:
    """
    Whether a non-nullable column's cells are never empty. CSVW reads an empty cell as null, so a string that may be
    "" can't be required: only strings with a format, a set of values or a minimum length can.
    """

    schema = resolve(schema, definitions)
    if schema.get("type") != "string":
        return scalar_datatype(schema) is not None

    return bool(schema.get("format") or schema.get("enum") or schema.get("const") or schema.get("minLength"))


def single_datastream(request):
    """The datastream an observations request filters to, if it names exactly one and the user can view it."""

    from core.sta.models import Datastream

    ids = set(request.GET.getlist("datastreamId"))
    if len(ids) != 1:
        return None

    try:
        datastream_id = uuid.UUID(ids.pop())
    except ValueError:
        return None

    return (
        request.principal.filter_by_permission(Datastream.objects, "can_view")
        .select_related("monitoring_site__workspace", "unit", "observed_property")
        .filter(pk=datastream_id)
        .first()
    )


def describe_datastream(table: dict, columns: list[dict], datastream) -> None:
    """
    Adds a datastream's description to the metadata of its observations, with its monitoring site, and its no-data
    value to results.
    """

    site = datastream.monitoring_site
    table["dc:title"] = datastream.name or table["dc:title"]
    if datastream.description:
        table["dc:description"] = datastream.description
    table["dc:publisher"] = site.workspace.name
    table["dc:spatial"] = describe_site(site)
    if site.data_disclaimer:
        table["dc:rights"] = site.data_disclaimer

    result = next((column for column in columns if column["name"] == "result"), None)
    if result is None:
        return

    # Written as the result cells are, so the no-data value matches them exactly (-9999.0, not -9999).
    result["null"] = ["", cell(datastream.no_data_value)]
    result.pop("required", None)
    result["schema:unitText"] = datastream.unit.symbol
    if datastream.unit.definition:
        result["schema:unitCode"] = {"@id": datastream.unit.definition}
    if datastream.observed_property.definition:
        result["schema:propertyID"] = {"@id": datastream.observed_property.definition}


def describe_site(site) -> dict:
    """A monitoring site as a schema.org place, identified by its item in the API."""

    geo: dict[str, Any] = {
        "@type": "schema:GeoCoordinates",
        "schema:latitude": float(site.latitude),
        "schema:longitude": float(site.longitude),
    }
    if site.elevation_m is not None:
        geo["schema:elevation"] = float(site.elevation_m)

    place: dict[str, Any] = {
        "@id": items_url("monitoring-sites") + str(site.id),
        "@type": "schema:Place",
        "schema:name": site.name,
        "schema:identifier": site.code,
        "schema:geo": geo,
    }
    if site.description:
        place["schema:description"] = site.description

    return place
