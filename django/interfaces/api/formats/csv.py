import csv
import io
from datetime import datetime
from functools import cache
from typing import Any, Optional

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
            for bucket, resources in (document.included or {}).items():
                section, titles = bucket_titles(bucket)
                for resource in resources:
                    lines += ["", f"{section}: {resource.get('name') or resource.get('id')}", "-" * 37]
                    lines.extend(
                        f"{titles[name]}: " + "\n  ".join(cell(value).splitlines())
                        for name, value in resource.items()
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
    The CSV columns of a collection's items: its item schema's properties by their API names, id first, with the
    titles that head them in annotated CSV.
    """

    properties = item_json_schema(item_schema)["properties"]

    return {name: properties[name]["title"] for name in ("id", *(name for name in properties if name != "id"))}


@cache
def bucket_titles(bucket: str) -> tuple[str, dict[str, str]]:
    """The section title of a bucket of included resources, and the titles of their properties by API name."""

    from interfaces.api.schemas.base import IncludePaths, human_title  # The schemas import the formats.

    fields = IncludePaths.bucket_schema(bucket).model_fields.items()
    titles = {field.serialization_alias or field.alias or name: field.title for name, field in fields}

    return human_title(bucket), titles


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
