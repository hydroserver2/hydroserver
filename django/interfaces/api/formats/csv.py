import csv
import io
import uuid
from datetime import datetime
from functools import cache
from typing import Any, Iterable, Optional

import orjson
from django.utils import timezone
from django.utils.module_loading import import_string

from interfaces.api.collections import CollectionDefinition
from interfaces.api.formats.base import DocumentKind, EncodeContext, Format
from interfaces.api.formats.document import ResponseDocument
from interfaces.api.formats.geojson.encoder import requested_properties

UTC_NOTE = (
    "Output date/time values are in UTC unless they were input to HydroServer without time zone offset "
    "information. In that case, date/time values are output as they were supplied to HydroServer."
)


class CSVFormat(Format):
    """
    CSV (RFC 4180): a header row, then one row per item, with the columns of the collection's item schema. Under the
    annotated profile, the header row has the titles of the item schema's fields, and # comment lines before it
    describe the resources the include parameter names, by the titles of their schemas' fields; without it the file
    is plain CSV with API names, and include is ignored. OGC defines no CSV conformance class.
    """

    key = "csv"
    media_type = "text/csv"
    description = "CSV, one row per item. Links are in the Link header."
    links_in_body = False
    includes_profile = "annotated"

    @property
    def content_type(self) -> str:
        return f"{self.media_type}; charset=utf-8; header=present"

    def encode(self, document: ResponseDocument, context: EncodeContext) -> bytes:
        request = context.request
        requested = requested_properties(request)
        columns = {
            name: title
            for name, title in item_columns(context.collection.item_schema).items()
            if requested is None or name in requested
        }
        buffer = io.StringIO()

        profile = getattr(request, "response_profile", None)
        annotated = profile is not None and profile.key == self.includes_profile
        if annotated:
            lines = ["=" * 77, f"Generated on: {timezone.now().isoformat()}", UTC_NOTE]
            included = document.included or {}
            implied = implied_ids(included)
            for bucket, resources in included.items():
                section, titles = bucket_titles(bucket, singular=len(resources) == 1)
                for resource in resources:
                    lines += ["", f"{section}: {resource.get('name') or resource.get('id')}", "-" * 37]
                    lines.extend(
                        f"{title}: " + "\n  ".join(cell(resource[name]).splitlines())
                        for name, title in titles.items()
                        if name in resource and not is_implied(name, resource[name], implied)
                    )
            lines.append("=" * 77)
            buffer.writelines(
                f"# {line}\r\n" if line else "#\r\n" for text in lines for line in text.splitlines() or [""]
            )

        writer = csv.writer(buffer, lineterminator="\r\n")
        writer.writerow(columns.values() if annotated else columns)
        for item in [document.items] if document.is_item else document.items:
            cells = [cell(item.get(name)) for name in columns]
            # The csv module doesn't quote a first cell starting with #, which readers that skip comments would drop.
            if cells and cells[0].startswith("#"):
                buffer.write('"{}"{}'.format(cells[0].replace('"', '""'), "," if len(cells) > 1 else ""))
                cells = cells[1:]
            writer.writerow(cells)

        return buffer.getvalue().encode()

    def headers(self, context: EncodeContext) -> dict[str, str]:
        segment = context.request.path_info.rstrip("/").rsplit("/", 1)[1]
        name = context.collection.id if segment == "items" else f"{context.collection.id}-{segment}"

        return {"Content-Disposition": f'inline; filename="{name}.csv"'}

    def document_content(self, collection: CollectionDefinition, kind: DocumentKind) -> Optional[dict]:
        return {"schema": {"type": "string"}, "example": ",".join(item_columns(collection.item_schema)) + "\r\n"}


@cache
def item_json_schema(item_schema: str) -> dict:
    """The JSON schema of a collection's items as responses serialize them, with properties by their API names."""

    return import_string(item_schema).model_json_schema(mode="serialization", by_alias=True)


@cache
def item_columns(item_schema: str) -> dict[str, str]:
    """
    The CSV columns of a collection's items: its item schema's properties by their API names, in its CSV field order,
    with the titles that head them in annotated CSV.
    """

    properties = item_json_schema(item_schema)["properties"]

    return {name: properties[name]["title"] for name in csv_order(import_string(item_schema), properties)}


@cache
def bucket_titles(bucket: str, singular: bool = False) -> tuple[str, dict[str, str]]:
    """
    The section title of a bucket of included resources, singular for a bucket of one resource, and the titles of
    their properties by API name, in their schema's CSV field order.
    """

    from interfaces.api.schemas import base  # The schemas import the formats.

    schema = base.IncludePaths.bucket_schema(bucket)
    fields = {
        field.serialization_alias or field.alias or name: field.title for name, field in schema.model_fields.items()
    }
    title = base.human_title(bucket)

    return base.singular(title) if singular else title, {name: fields[name] for name in csv_order(schema, fields)}


def csv_order(schema: type, names: Iterable[str]) -> list[str]:
    """
    API names of a schema's properties in CSV order: those in its csv_field_order first, in that order, then the rest
    in schema order, id first.
    """

    names = list(names)
    order = [name for name in getattr(schema, "csv_field_order", ()) if name in names]
    rest = [name for name in names if name not in order]

    return [*order, *sorted(rest, key=lambda name: name != "id")]


def implied_ids(included: dict[str, list[dict]]) -> set[str]:
    """
    The IDs of the included resources that are the only ones in their buckets. A reference to one of them repeats
    what its own section says, so annotated CSV leaves those references out.
    """

    return {
        str(resources[0]["id"]) for resources in included.values() if len(resources) == 1 and resources[0].get("id")
    }


def is_implied(name: str, value: Any, implied: set[str]) -> bool:
    """Whether a property of an included resource references one of the implied IDs, by its API name and value."""

    return name != "id" and name.endswith("Id") and isinstance(value, (str, uuid.UUID)) and str(value) in implied


def cell(value: Any) -> str:
    """
    Encodes a value as a CSV cell: null as empty, booleans and date-times as in JSON, lists of single values joined
    with ;, and objects, or lists of them, as compact JSON.
    """

    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, dict) or (isinstance(value, list) and any(isinstance(v, (dict, list)) for v in value)):
        return orjson.dumps(value, default=str).decode()
    if isinstance(value, list):
        return ";".join(cell(v) for v in value)

    return str(value)
