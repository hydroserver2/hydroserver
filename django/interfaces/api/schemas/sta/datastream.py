import uuid

from typing import Annotated, ClassVar, Literal, Optional
from pydantic import AliasPath, AliasChoices, BeforeValidator, WithJsonSchema, field_validator
from pydantic.alias_generators import to_camel
from ninja import Schema, Field, Query

from core.types import ISODatetime
from interfaces.api.schemas import (
    IncludePaths,
    BaseGetResponse,
    BasePostBody,
    BasePatchBody,
    BaseQueryParameters,
    CollectionQueryParameters,
    ExtentQueryParameters,
    WorkspaceResponse,
    MonitoringSiteResponse,
    ObservedPropertyResponse,
    UnitResponse,
    MethodResponse,
    ProcessingLevelResponse,
    split_comma_separated,
    comma_array_schema,
    split_sortby,
    sortby_array_schema,
    QueryBool,
)
from interfaces.api.schemas.sta.linked_resource import LinkedResourceGetResponse
from interfaces.api.schemas.sta.tags import reject_empty_tag_keys_and_values
from interfaces.api.schemas.sta.vocabulary import VocabularyResponse
from core.sta.models import SampledMedium, AggregationStatistic, DatastreamStatus, ZReference
from interfaces.api.schemas.base import ItemId, NewItemId, TextSearchQuery, text_search_query


DatastreamType = Literal["timeSeriesCoverage", "profileCoverage"]


class DatastreamFields(Schema):
    name: str = Field(..., max_length=255)
    description: str
    type: DatastreamType = "timeSeriesCoverage"
    z_reference: Optional[str] = Field(None, max_length=255)
    sampled_medium: str = Field(..., max_length=255)
    no_data_value: float
    aggregation_statistic: str = Field(..., max_length=255)
    time_aggregation_interval: float
    status: Optional[str] = Field(None, max_length=255)
    is_private: bool = False
    is_restricted: bool = False
    time_aggregation_interval_unit: Literal["seconds", "minutes", "hours", "days"]
    intended_time_spacing: Optional[float] = None
    intended_time_spacing_unit: Optional[
        Literal["seconds", "minutes", "hours", "days"]
    ] = None


class DatastreamStatisticsFields(Schema):
    """Observation statistics the server maintains; returned in responses but never writable."""

    value_count: Optional[int] = Field(None, ge=0)
    phenomenon_begin_time: Optional[ISODatetime] = None
    phenomenon_end_time: Optional[ISODatetime] = None
    result_begin_time: Optional[ISODatetime] = None
    result_end_time: Optional[ISODatetime] = None
    z_min: Optional[float] = None
    z_max: Optional[float] = None


class DatastreamRelatedFields(Schema):
    monitoring_site_id: uuid.UUID
    method_id: uuid.UUID
    observed_property_id: uuid.UUID
    processing_level_id: uuid.UUID
    unit_id: uuid.UUID
    z_unit_id: Optional[uuid.UUID] = None


DATASTREAM_INCLUDE_RELATIONS = {
    "workspace": {
        "path": "monitoring_site__workspace",
        "bucket": "workspaces",
        "response_schema": WorkspaceResponse,
        "includes": "interfaces.api.schemas.iam.workspace.WORKSPACE_INCLUDE_RELATIONS",
    },
    "monitoringSite": {
        "path": "monitoring_site",
        "bucket": "monitoringSites",
        "response_schema": MonitoringSiteResponse,
        "includes": "interfaces.api.schemas.sta.monitoring_site.MONITORING_SITE_INCLUDE_RELATIONS",
        "prefetch_related": ["monitoring_site_linked_resources"],
    },
    "method": {
        "path": "method",
        "bucket": "methods",
        "response_schema": MethodResponse,
        "includes": "interfaces.api.schemas.sta.method.METHOD_INCLUDE_RELATIONS",
    },
    "observedProperty": {
        "path": "observed_property",
        "bucket": "observedProperties",
        "response_schema": ObservedPropertyResponse,
        "includes": "interfaces.api.schemas.sta.observed_property.OBSERVED_PROPERTY_INCLUDE_RELATIONS",
    },
    "processingLevel": {
        "path": "processing_level",
        "bucket": "processingLevels",
        "response_schema": ProcessingLevelResponse,
        "includes": "interfaces.api.schemas.sta.processing_level.PROCESSING_LEVEL_INCLUDE_RELATIONS",
    },
    "unit": {
        "path": "unit",
        "bucket": "units",
        "response_schema": UnitResponse,
        "includes": "interfaces.api.schemas.sta.unit.UNIT_INCLUDE_RELATIONS",
    },
    "zUnit": {
        "path": "z_unit",
        "bucket": "units",
        "response_schema": UnitResponse,
        "includes": "interfaces.api.schemas.sta.unit.UNIT_INCLUDE_RELATIONS",
    },
    "zReference": {
        "bucket": "zReferences",
        "response_schema": VocabularyResponse,
        "vocabulary_model": ZReference,
        "value_field": "z_reference",
    },
    "sampledMedium": {
        "bucket": "sampledMediums",
        "response_schema": VocabularyResponse,
        "vocabulary_model": SampledMedium,
        "value_field": "sampled_medium",
    },
    "aggregationStatistic": {
        "bucket": "aggregationStatistics",
        "response_schema": VocabularyResponse,
        "vocabulary_model": AggregationStatistic,
        "value_field": "aggregation_statistic",
    },
    "status": {
        "bucket": "datastreamStatuses",
        "response_schema": VocabularyResponse,
        "vocabulary_model": DatastreamStatus,
        "value_field": "status",
    },
}

_sortby_fields = (
    "name",
    "type",
    "zReference",
    "sampledMedium",
    "status",
    "isPrivate",
    "isRestricted",
    "aggregationStatistic",
    "valueCount",
    "phenomenonBeginTime",
    "phenomenonEndTime",
    "resultBeginTime",
    "resultEndTime",
)
DatastreamSortByFields = Literal[
    *_sortby_fields, *[f"-{f}" for f in _sortby_fields]
]

_property_fields = (
    "id",
    "workspaceId",
    *(to_camel(name) for name in DatastreamFields.model_fields),
    *(to_camel(name) for name in DatastreamStatisticsFields.model_fields),
    *(to_camel(name) for name in DatastreamRelatedFields.model_fields),
    "tags",
    "linkedResources",
)
DatastreamPropertyName = Literal[*_property_fields]


class DatastreamFilterFields(Schema):
    properties: Annotated[
        Optional[list[DatastreamPropertyName]],
        BeforeValidator(split_comma_separated),
        WithJsonSchema(comma_array_schema(DatastreamPropertyName)),
    ] = Query(
        None,
        description="Comma-separated list of properties to include in the response. "
        "All properties are returned if omitted.",
    )
    include: Annotated[
        Optional[list[str]],
        BeforeValidator(split_comma_separated),
        IncludePaths(DATASTREAM_INCLUDE_RELATIONS),
    ] = Query(
        None,
        description="Comma-separated list of related resources to include in the response.",
    )


class DatastreamItemQueryParameters(DatastreamFilterFields, BaseQueryParameters):
    pass


class DatastreamQueryParameters(DatastreamFilterFields, CollectionQueryParameters, ExtentQueryParameters):
    sortby: Annotated[
        Optional[list[DatastreamSortByFields]],
        BeforeValidator(split_sortby),
        WithJsonSchema(sortby_array_schema(DatastreamSortByFields)),
    ] = Query([], description="Select one or more fields to sort the response by.")
    q: TextSearchQuery = text_search_query()
    monitoring_site__workspace_id: list[uuid.UUID] = Query(
        [], description="Datastreams in this workspace. Matches `id` in `workspaces`.", alias="workspaceId"
    )
    monitoring_site_id: list[uuid.UUID] = Query(
        [],
        description="Datastreams at this monitoring site. Matches `id` in `monitoring-sites`.",
    )
    method_id: list[uuid.UUID] = Query(
        [], description="Datastreams produced by this method. Matches `id` in `methods`."
    )
    observed_property_id: list[uuid.UUID] = Query(
        [],
        description="Datastreams that observe this observed property. Matches `id` in `observed-properties`.",
    )
    processing_level_id: list[uuid.UUID] = Query(
        [], description="Datastreams at this processing level. Matches `id` in `processing-levels`."
    )
    unit_id: list[uuid.UUID] = Query([], description="Datastreams in this unit. Matches `id` in `units`.")
    z_unit_id: list[uuid.UUID] = Query(
        [], description="Profile coverage datastreams with z in this unit. Matches `id` in `units`."
    )
    z_reference: list[str] = Query(
        [], description="Profile coverage datastreams measuring z from this datum. Matches `name` in `z-references`."
    )
    observations__result_qualifier_id: list[uuid.UUID] = Query(
        [],
        description="Not supported yet. Any value returns no datastreams.",
        alias="resultQualifier",
    )
    type: list[DatastreamType] = Query([], description="Datastreams of this type.")
    sampled_medium: list[str] = Query(
        [], description="Datastreams with this sampled medium. Matches `name` in `sampled-mediums`."
    )
    status: list[str | Literal["null"]] = Query(
        [],
        description="Datastreams with this status. Matches `name` in `datastream-statuses`. `null` matches "
        "datastreams without a status.",
    )
    aggregation_statistic: list[str] = Query(
        [],
        description="Datastreams with this aggregation statistic. Matches `name` in `aggregation-statistics`.",
    )
    tag: list[str] = Query(
        [],
        description="Datastreams with this tag, as `{key}:{value}`. Repeat the parameter to require several "
        "tags.",
    )
    monitoring_site__type: list[str] = Query(
        [],
        description="Datastreams at monitoring sites of this type. Matches `name` in `monitoring-site-types`.",
        alias="monitoringSiteType",
    )
    monitoring_site__country: list[str | Literal["null"]] = Query(
        [],
        description="Datastreams at monitoring sites in this country, as an ISO 3166-1 alpha-2 code such as `US`. "
        "`null` matches sites without one.",
        alias="monitoringSiteCountry",
    )
    monitoring_site__admin_area_1: list[str | Literal["null"]] = Query(
        [],
        description="Datastreams at monitoring sites in this first-level administrative area, such as a state or "
        "province. `null` matches sites without one.",
        alias="monitoringSiteAdminArea1",
    )
    monitoring_site__admin_area_2: list[str | Literal["null"]] = Query(
        [],
        description="Datastreams at monitoring sites in this second-level administrative area, such as a county. "
        "`null` matches sites without one.",
        alias="monitoringSiteAdminArea2",
    )
    monitoring_site__tag: list[str] = Query(
        [],
        description="Datastreams at monitoring sites with this tag, as `{key}:{value}`. Repeat the parameter to "
        "require several tags.",
        alias="monitoringSiteTag",
    )
    is_private: Optional[QueryBool] = Query(
        None,
        description="`false` returns only datastreams that are public at every level: the datastream, its "
        "monitoring site, and its workspace. `true` returns only datastreams that are private at "
        "every level.",
    )
    value_count__lte: Optional[int] = Query(
        None,
        description="Datastreams with at most this many observations.",
        alias="maxValueCount",
    )
    value_count__gte: Optional[int] = Query(
        None,
        description="Datastreams with at least this many observations.",
        alias="minValueCount",
    )


class DatastreamVisualizationBootstrapQueryParameters(BaseQueryParameters):
    monitoring_site__workspace_id: list[uuid.UUID] = Query(
        [], description="Datastreams in this workspace. Matches `id` in `workspaces`.", alias="workspaceId"
    )


class VisualizationMonitoringSiteResponse(BaseGetResponse, ItemId):
    workspace_id: uuid.UUID
    name: str = Field(..., max_length=200)
    code: str = Field(..., max_length=200)


class VisualizationObservedPropertyResponse(BaseGetResponse, ItemId):
    name: str = Field(..., max_length=255)
    code: Optional[str] = Field(None, max_length=255)


class VisualizationProcessingLevelResponse(BaseGetResponse, ItemId):
    name: str = Field(..., max_length=255)


class VisualizationDatastreamResponse(BaseGetResponse, ItemId):
    name: str = Field(..., max_length=255)
    monitoring_site_id: uuid.UUID
    method_id: uuid.UUID
    method_name: str = Field(..., max_length=255)
    observed_property_id: uuid.UUID
    processing_level_id: uuid.UUID
    unit_id: uuid.UUID
    unit_name: str = Field(..., max_length=255)
    unit_symbol: str = Field(..., max_length=255)
    type: DatastreamType
    z_reference: Optional[str] = Field(None, max_length=255)
    z_unit_id: Optional[uuid.UUID] = None
    z_unit_symbol: Optional[str] = Field(None, max_length=255)
    no_data_value: float
    aggregation_statistic: str = Field(..., max_length=255)
    time_aggregation_interval: float
    time_aggregation_interval_unit: Literal[
        "seconds", "minutes", "hours", "days"
    ]
    value_count: Optional[int] = Field(None, ge=0)
    phenomenon_begin_time: Optional[ISODatetime] = None
    phenomenon_end_time: Optional[ISODatetime] = None
    intended_time_spacing: Optional[float] = None
    intended_time_spacing_unit: Optional[
        Literal["seconds", "minutes", "hours", "days"]
    ] = None


class DatastreamVisualizationBootstrapResponse(BaseGetResponse):
    monitoring_sites: list[VisualizationMonitoringSiteResponse]
    datastreams: list[VisualizationDatastreamResponse]
    observed_properties: list[VisualizationObservedPropertyResponse]
    processing_levels: list[VisualizationProcessingLevelResponse]


class DatastreamProperties(
    BaseGetResponse, DatastreamFields, DatastreamStatisticsFields, DatastreamRelatedFields
):
    workspace_id: uuid.UUID = Field(
        ..., validation_alias=AliasChoices("workspaceId", AliasPath("monitoring_site", "workspace_id"))
    )
    tags: dict[str, str] = {}
    datastream_linked_resources: list[LinkedResourceGetResponse] = Field(..., alias="linkedResources")


class DatastreamResponse(DatastreamProperties, ItemId):
    csv_field_order: ClassVar[tuple[str, ...]] = (
        "id",
        "name",
        "description",
        "type",
        "status",
        "isPrivate",
        "isRestricted",
        "workspaceId",
        "monitoringSiteId",
        "observedPropertyId",
        "unitId",
        "methodId",
        "processingLevelId",
        "sampledMedium",
        "aggregationStatistic",
        "timeAggregationInterval",
        "timeAggregationIntervalUnit",
        "intendedTimeSpacing",
        "intendedTimeSpacingUnit",
        "noDataValue",
        "zReference",
        "zUnitId",
        "zMin",
        "zMax",
        "valueCount",
        "phenomenonBeginTime",
        "phenomenonEndTime",
        "resultBeginTime",
        "resultEndTime",
        "tags",
        "linkedResources",
    )


class DatastreamPostBody(BasePostBody, DatastreamFields, DatastreamRelatedFields, NewItemId):
    tags: dict[str, str] = {}

    _validate_tags = field_validator("tags", mode="after")(reject_empty_tag_keys_and_values)


class DatastreamPatchBody(BasePatchBody, DatastreamFields, DatastreamRelatedFields):
    tags: dict[str, str | None] = {}

    _validate_tags = field_validator("tags", mode="after")(reject_empty_tag_keys_and_values)
