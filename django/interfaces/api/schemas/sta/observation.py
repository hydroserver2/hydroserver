import uuid

from typing import Optional, Literal, Annotated
from pydantic import AliasPath, AliasChoices, BeforeValidator, WithJsonSchema, model_validator, model_serializer
from pydantic.alias_generators import to_camel
from ninja import Schema, Query, Field

from core.types.iso_datetime import ISODatetime, validate_iso_datetime
from core.sta.models import ResultQualifier
from interfaces.api.schemas import (
    IncludePaths,
    BaseGetResponse,
    BasePostBody,
    BaseQueryParameters,
    CollectionQueryParameters,
    ExtentQueryParameters,
    WorkspaceResponse,
    DatastreamResponse,
    split_comma_separated,
    comma_array_schema,
    split_sortby,
    sortby_array_schema,
)
from interfaces.api.schemas.sta.datastream import DatastreamType
from interfaces.api.schemas.sta.result_qualifier import ResultQualifierResponse
from interfaces.api.schemas.base import ItemId, NewItemId, TextSearchQuery, text_search_query


class ObservationFields(Schema):
    phenomenon_time: ISODatetime
    z: Optional[float] = None
    result: float
    result_qualifiers: list[str] = []


OBSERVATION_INCLUDE_RELATIONS = {
    "datastream": {
        "path": "datastream",
        "bucket": "datastreams",
        "response_schema": DatastreamResponse,
        "includes": "interfaces.api.schemas.sta.datastream.DATASTREAM_INCLUDE_RELATIONS",
    },
    "workspace": {
        "path": "datastream__monitoring_site__workspace",
        "bucket": "workspaces",
        "response_schema": WorkspaceResponse,
        "includes": "interfaces.api.schemas.iam.workspace.WORKSPACE_INCLUDE_RELATIONS",
    },
    "resultQualifiers": {
        "bucket": "resultQualifiers",
        "response_schema": ResultQualifierResponse,
        "includes": "interfaces.api.schemas.sta.result_qualifier.RESULT_QUALIFIER_INCLUDE_RELATIONS",
        "scoped_vocabulary_model": ResultQualifier,
        "value_field": "result_qualifiers",
        "workspace_path": "datastream__monitoring_site__workspace_id",
    },
}

_sortby_fields = ("phenomenonTime", "z", "datastreamId")
ObservationSortByFields = Literal[
    *_sortby_fields, *[f"-{f}" for f in _sortby_fields]
]

_property_fields = (
    "id",
    "workspaceId",
    "datastreamId",
    *(to_camel(name) for name in ObservationFields.model_fields),
)
ObservationPropertyName = Literal[*_property_fields]


class ObservationFilterFields(Schema):
    properties: Annotated[
        Optional[list[ObservationPropertyName]],
        BeforeValidator(split_comma_separated),
        WithJsonSchema(comma_array_schema(ObservationPropertyName)),
    ] = Query(
        None,
        description="Comma-separated list of properties to include in the response. "
        "All properties are returned if omitted.",
    )
    include: Annotated[
        Optional[list[str]],
        BeforeValidator(split_comma_separated),
        IncludePaths(OBSERVATION_INCLUDE_RELATIONS),
    ] = Query(
        None,
        description="Comma-separated list of related resources to include in the response.",
    )


class ObservationItemQueryParameters(ObservationFilterFields, BaseQueryParameters):
    pass


class ObservationQueryParameters(ObservationFilterFields, CollectionQueryParameters, ExtentQueryParameters):
    q: TextSearchQuery = text_search_query(searchable=False)
    datastream_id: list[uuid.UUID] = Query(
        [], description="Observations in this datastream. Matches `id` in `datastreams`."
    )
    sortby: Annotated[
        Optional[list[ObservationSortByFields]],
        BeforeValidator(split_sortby),
        WithJsonSchema(sortby_array_schema(ObservationSortByFields)),
    ] = Query([], description="Select one or more fields to sort the response by.")
    result_qualifiers: list[str] = Query(
        [], description="Observations with this result qualifier. Matches `name` in `result-qualifiers`."
    )
    min_z: Optional[float] = Query(None, description="Observations with a z at or above this value.")
    max_z: Optional[float] = Query(None, description="Observations with a z at or below this value.")
    workspace_id: list[uuid.UUID] = Query(
        [], description="Observations of datastreams in this workspace. Matches `id` in `workspaces`."
    )
    monitoring_site_id: list[uuid.UUID] = Query(
        [],
        description="Observations of datastreams at this monitoring site. Matches `id` in `monitoring-sites`.",
    )
    observed_property_id: list[uuid.UUID] = Query(
        [],
        description="Observations of datastreams that observe this observed property. Matches `id` in "
        "`observed-properties`.",
    )
    processing_level_id: list[uuid.UUID] = Query(
        [],
        description="Observations of datastreams at this processing level. Matches `id` in `processing-levels`.",
    )
    method_id: list[uuid.UUID] = Query(
        [], description="Observations of datastreams produced by this method. Matches `id` in `methods`."
    )
    unit_id: list[uuid.UUID] = Query(
        [], description="Observations of datastreams in this unit. Matches `id` in `units`."
    )
    type: list[DatastreamType] = Query([], description="Observations of datastreams of this type.")
    datastream_status: list[str | Literal["null"]] = Query(
        [],
        description="Observations of datastreams with this status. Matches `name` in `datastream-statuses`. "
        "`null` matches datastreams without a status.",
    )
    datastream_sampled_medium: list[str] = Query(
        [],
        description="Observations of datastreams with this sampled medium. Matches `name` in `sampled-mediums`.",
    )
    datastream_aggregation_statistic: list[str] = Query(
        [],
        description="Observations of datastreams with this aggregation statistic. Matches `name` in "
        "`aggregation-statistics`.",
    )
    datastream_z_reference: list[str] = Query(
        [],
        description="Observations of profile coverage datastreams measuring z from this datum. Matches `name` in "
        "`z-references`.",
    )
    datastream_tag: list[str] = Query(
        [],
        description="Observations of datastreams with this tag, as `{key}:{value}`. Repeat the parameter to "
        "require several tags.",
    )
    monitoring_site_type: list[str] = Query(
        [],
        description="Observations at monitoring sites of this type. Matches `name` in `monitoring-site-types`.",
    )
    monitoring_site_country: list[str | Literal["null"]] = Query(
        [],
        description="Observations at monitoring sites in this country, as an ISO 3166-1 alpha-2 code such as `US`. "
        "`null` matches sites without one.",
    )
    monitoring_site_admin_area_1: list[str | Literal["null"]] = Query(
        [],
        description="Observations at monitoring sites in this first-level administrative area, such as a state or "
        "province. `null` matches sites without one.",
    )
    monitoring_site_admin_area_2: list[str | Literal["null"]] = Query(
        [],
        description="Observations at monitoring sites in this second-level administrative area, such as a county. "
        "`null` matches sites without one.",
    )
    monitoring_site_tag: list[str] = Query(
        [],
        description="Observations at monitoring sites with this tag, as `{key}:{value}`. Repeat the parameter to "
        "require several tags.",
    )


class LatestObservationQueryParameters(ObservationQueryParameters):
    """
    The observations filters. The inherited datetime filter matches datastreams whose latest observation falls in
    the interval.
    """

    datastream_id: list[uuid.UUID] = Query(
        [], description="The latest observation(s) of this datastream. Matches `id` in `datastreams`."
    )


class ObservationProperties(BaseGetResponse, ObservationFields):
    workspace_id: uuid.UUID = Field(
        ...,
        validation_alias=AliasChoices(
            "workspaceId", AliasPath("datastream", "monitoring_site", "workspace_id")
        ),
    )
    datastream_id: uuid.UUID


class ObservationResponse(ObservationProperties, ItemId):
    pass


OBSERVATION_GROUP_FIELDS = {
    "id": "id",
    "phenomenonTime": "phenomenon_time",
    "z": "z",
    "result": "result",
    "resultQualifiers": "result_qualifiers",
}
OBSERVATION_GROUP_WORKSPACE_FIELD = "datastream__monitoring_site__workspace_id"

ObservationGroupField = Literal[*OBSERVATION_GROUP_FIELDS]


def without_unselected(data: dict, keys: tuple[str, ...]) -> dict:
    """Leaves out the given members when they're absent (None) because the properties parameter didn't select them."""

    return {key: value for key, value in data.items() if key not in keys or value is not None}


class ObservationGroup(BaseGetResponse):
    """A datastream's observations on a page of the row or column profile."""

    datastream_id: uuid.UUID
    workspace_id: Optional[uuid.UUID] = None

    @model_serializer(mode="wrap")
    def _omit_unselected(self, handler):
        return without_unselected(handler(self), ("workspaceId",))

    @staticmethod
    def filter_properties(group: dict, requested: set[str]) -> dict:
        """
        Leaves groups as they are: the observation service reads only the selected properties into them, keeping
        datastreamId, which identifies a group.
        """

        return group


class ObservationRowResponse(ObservationGroup):
    fields: list[ObservationGroupField]
    rows: list[list]


class ObservationColumns(BaseGetResponse):
    id: Optional[list[uuid.UUID]] = None
    phenomenon_time: Optional[list] = None
    z: Optional[list] = None
    result: Optional[list] = None
    result_qualifiers: Optional[list] = None

    @model_serializer(mode="wrap")
    def _omit_unselected(self, handler):
        return without_unselected(handler(self), tuple(OBSERVATION_GROUP_FIELDS))


class ObservationColumnResponse(ObservationGroup):
    columns: ObservationColumns


class ObservationPostBody(BasePostBody, ObservationFields, NewItemId):
    datastream_id: uuid.UUID


class ObservationBulkPostQueryParameters(BaseQueryParameters):
    mode: Optional[Literal["insert", "append", "backfill", "replace"]] = Query(
        None,
        description=(
            "Specifies how new observations are added to the datastream. "
            "`insert` allows observations at any timestamp. "
            "`append` adds only future observations (after the latest existing timestamp). "
            "`backfill` adds only historical observations (before the earliest existing timestamp). "
            "`replace` deletes all observations in the range of provided observations before inserting new ones, "
            "or in `phenomenonTimeStart` to `phenomenonTimeEnd` when given."
        ),
    )
    phenomenon_time_start: Optional[ISODatetime] = Query(
        None,
        description="Start of the range `replace` deletes. Requires `phenomenonTimeEnd`.",
    )
    phenomenon_time_end: Optional[ISODatetime] = Query(
        None,
        description="End of the range `replace` deletes. Requires `phenomenonTimeStart`.",
    )

class ObservationBulkPostBody(BasePostBody):
    datastream_id: uuid.UUID
    fields: list[Literal["phenomenonTime", "z", "result", "resultQualifiers"]]
    data: list[list]

    @model_validator(mode="after")
    def convert_data(self):
        field_map = {field: idx for idx, field in enumerate(self.fields)}
        rows = self.data

        width = len(self.fields)
        for i, row in enumerate(rows, start=1):
            if len(row) != width:
                raise ValueError(
                    f"Row {i} has {len(row)} values; expected {width} ({', '.join(self.fields)})"
                )

        phenomenon_time_idx = field_map.get("phenomenonTime")
        number_idxs = [field_map[field] for field in ("z", "result") if field in field_map]

        for row in rows:
            if phenomenon_time_idx is not None and isinstance(
                row[phenomenon_time_idx], str
            ):
                row[phenomenon_time_idx] = validate_iso_datetime(
                    row[phenomenon_time_idx]
                )
            for idx in number_idxs:
                if row[idx] is not None:
                    try:
                        row[idx] = float(row[idx])
                    except OverflowError:
                        raise ValueError(f"{self.fields[idx]} is too large")

        return self


class ObservationBulkColumnarPostBody(BasePostBody):
    datastream_id: uuid.UUID
    phenomenon_time: list[ISODatetime]
    z: list[Optional[float]] = []
    result: list[Optional[float]]
    result_qualifiers: list[list[str]] = []

    @model_validator(mode="after")
    def validate_lengths(self):
        n = len(self.phenomenon_time)
        if len(self.result) != n:
            raise ValueError("result must have the same length as phenomenonTime")
        if self.z and len(self.z) != n:
            raise ValueError("z must have the same length as phenomenonTime")
        if self.result_qualifiers and len(self.result_qualifiers) != n:
            raise ValueError(
                "resultQualifiers must have the same length as phenomenonTime"
            )
        if not self.result_qualifiers:
            self.result_qualifiers = [[] for _ in range(n)]
        return self

    @property
    def fields(self) -> list[str]:
        return ["phenomenonTime", *(["z"] if self.z else []), "result", "resultQualifiers"]

    @property
    def data(self) -> list[tuple]:
        if self.z:
            return list(zip(self.phenomenon_time, self.z, self.result, self.result_qualifiers))
        return list(zip(self.phenomenon_time, self.result, self.result_qualifiers))


class ObservationBulkDeleteBody(BasePostBody):
    datastream_id: uuid.UUID
    phenomenon_time_start: Optional[ISODatetime] = None
    phenomenon_time_end: Optional[ISODatetime] = None
