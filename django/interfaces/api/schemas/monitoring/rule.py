import uuid
from datetime import datetime
from typing import Optional, Literal, Annotated
from pydantic import BeforeValidator, WithJsonSchema
from pydantic.alias_generators import to_camel
from ninja import Schema, Query

from interfaces.api.schemas import (
    BaseGetResponse,
    BasePostBody,
    BasePatchBody,
    BaseQueryParameters,
    CollectionQueryParameters,
    ExtentQueryParameters,
    DatastreamResponse,
    split_comma_separated,
    comma_array_schema,
    split_sortby,
    sortby_array_schema,
)
from interfaces.api.schemas.base import ItemId, NewItemId, TextSearchQuery, text_search_query


WindowIntervalUnits = Literal["minutes", "hours", "days"]
RuleType = Literal["range", "rate_of_change", "persistence", "missing_data"]


class MonitoringRuleFields(Schema):
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    window_interval: Optional[int] = None
    window_interval_units: Optional[WindowIntervalUnits] = None


MONITORING_RULE_INCLUDE_RELATIONS = {
    "datastream": {
        "path": "datastream",
        "bucket": "datastreams",
        "response_schema": DatastreamResponse,
    },
}
MonitoringRuleIncludeRelation = Literal[*MONITORING_RULE_INCLUDE_RELATIONS.keys()]

_sortby_fields = ("id", "ruleType", "datastreamId", "lastCheckedAt")
MonitoringRuleSortByFields = Literal[
    *_sortby_fields, *[f"-{f}" for f in _sortby_fields]
]

_property_fields = (
    "id",
    "taskId",
    "datastreamId",
    "ruleType",
    "lastCheckedAt",
    *(to_camel(name) for name in MonitoringRuleFields.model_fields),
)
MonitoringRulePropertyName = Literal[*_property_fields]


class MonitoringRuleFilterFields(Schema):
    properties: Annotated[
        Optional[list[MonitoringRulePropertyName]],
        BeforeValidator(split_comma_separated),
        WithJsonSchema(comma_array_schema(MonitoringRulePropertyName)),
    ] = Query(
        None,
        description="Comma-separated list of properties to include in the response. "
        "All properties are returned if omitted.",
    )
    include: Annotated[
        Optional[list[MonitoringRuleIncludeRelation]],
        BeforeValidator(split_comma_separated),
        WithJsonSchema(comma_array_schema(MonitoringRuleIncludeRelation)),
    ] = Query(
        None,
        description="Comma-separated list of related resources to include in the response.",
    )


class MonitoringRuleItemQueryParameters(MonitoringRuleFilterFields, BaseQueryParameters):
    pass


class MonitoringRuleQueryParameters(MonitoringRuleFilterFields, CollectionQueryParameters, ExtentQueryParameters):
    q: TextSearchQuery = text_search_query(searchable=False)
    sortby: Annotated[
        Optional[list[MonitoringRuleSortByFields]],
        BeforeValidator(split_sortby),
        WithJsonSchema(sortby_array_schema(MonitoringRuleSortByFields)),
    ] = Query([], description="Select one or more fields to sort the response by.")
    datastream_id: list[uuid.UUID] = Query(
        [], description="Rules that check this datastream. Matches `id` in `datastreams`."
    )
    rule_type: list[str] = Query(
        [], description="Rules of this type: `range`, `rate_of_change`, `persistence`, or `missing_data`."
    )
    task_id: list[uuid.UUID] = Query(
        [], description="Rules of this monitoring task. Matches `id` in `monitoring-tasks`."
    )
    workspace_id: list[uuid.UUID] = Query(
        [], description="Rules of monitoring tasks in this workspace. Matches `id` in `workspaces`."
    )


class MonitoringRuleResponse(BaseGetResponse, MonitoringRuleFields, ItemId):
    task_id: uuid.UUID
    datastream_id: uuid.UUID
    rule_type: RuleType
    last_checked_at: Optional[datetime] = None


class MonitoringRulePostBody(BasePostBody, MonitoringRuleFields, NewItemId):
    task_id: uuid.UUID
    datastream_id: uuid.UUID
    rule_type: RuleType


class MonitoringRulePatchBody(BasePatchBody, MonitoringRuleFields):
    pass
