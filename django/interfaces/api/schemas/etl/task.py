import uuid

from typing import Optional, Any, Literal, Annotated
from pydantic import AliasPath, AliasChoices, BeforeValidator, WithJsonSchema
from pydantic.alias_generators import to_camel
from ninja import Query, Field, Schema

from core.types import Unset, ISODatetime
from interfaces.api.schemas import (
    IncludePaths,
    BaseGetResponse,
    BasePostBody,
    BasePatchBody,
    BaseQueryParameters,
    CollectionQueryParameters,
    ExtentQueryParameters,
    DataConnectionResponse,
    split_comma_separated,
    comma_array_schema,
    split_sortby,
    sortby_array_schema,
)
from interfaces.api.schemas.orchestration.schedule import (
    ScheduleResponse,
    SchedulePostBody,
    SchedulePatchBody,
    resolve_schedule,
)
from interfaces.api.schemas.orchestration.run import TaskRunResponse, resolve_latest_run
from interfaces.api.schemas.base import ItemId
from processing.orchestration.status import TaskStatus


class EtlTaskFields(Schema):
    name: str
    description: Optional[str] = None
    task_variables: dict[str, Any] = {}


ETL_TASK_INCLUDE_RELATIONS = {
    "dataConnection": {
        "path": "data_connection",
        "bucket": "dataConnections",
        "response_schema": DataConnectionResponse,
        "includes": "interfaces.api.schemas.etl.data_connection.DATA_CONNECTION_INCLUDE_RELATIONS",
    },
}

_sortby_fields = (
    "id",
    "name",
    "dataConnectionId",
    "dataConnectionName",
    "workspaceId",
    "workspaceName",
    "status",
    "latestRunStatus",
    "latestRunStartedAt",
    "latestRunFinishedAt",
)
EtlTaskSortByFields = Literal[*_sortby_fields, *[f"-{f}" for f in _sortby_fields]]

_property_fields = (
    "id",
    "workspaceId",
    "dataConnectionId",
    "schedule",
    "status",
    "latestRun",
    "mappingCount",
    *(to_camel(name) for name in EtlTaskFields.model_fields),
)
EtlTaskPropertyName = Literal[*_property_fields]


class EtlTaskFilterFields(Schema):
    properties: Annotated[
        Optional[list[EtlTaskPropertyName]],
        BeforeValidator(split_comma_separated),
        WithJsonSchema(comma_array_schema(EtlTaskPropertyName)),
    ] = Query(
        None,
        description="Comma-separated list of properties to include in the response. "
        "All properties are returned if omitted.",
    )
    include: Annotated[
        Optional[list[str]],
        BeforeValidator(split_comma_separated),
        IncludePaths(ETL_TASK_INCLUDE_RELATIONS),
    ] = Query(
        None,
        description="Comma-separated list of related resources to include in the response.",
    )


class EtlTaskItemQueryParameters(EtlTaskFilterFields, BaseQueryParameters):
    pass


class EtlTaskQueryParameters(EtlTaskFilterFields, CollectionQueryParameters, ExtentQueryParameters):
    sortby: Annotated[
        Optional[list[EtlTaskSortByFields]],
        BeforeValidator(split_sortby),
        WithJsonSchema(sortby_array_schema(EtlTaskSortByFields)),
    ] = Query([], description="Select one or more fields to sort the response by.")
    q: Optional[str] = Query(
        None,
        description="Full-text search query. Comma-separated terms are combined with OR; "
        "whitespace-separated words within a term are combined with AND.",
    )
    monitoring_site_id: list[uuid.UUID] = Query(
        [],
        description="ETL tasks with a mapping that loads data into a datastream at this monitoring site. "
        "Matches `id` in `monitoring-sites`.",
    )
    workspace_id: list[uuid.UUID] = Query(
        [], description="ETL tasks in this workspace. Matches `id` in `workspaces`."
    )
    data_connection_id: list[uuid.UUID] = Query(
        [], description="ETL tasks that use this data connection. Matches `id` in `etl-data-connections`."
    )
    status: list[TaskStatus] = Query([], description="Tasks with this display status.")
    latest_run_status: list[str | Literal["null"]] = Query(
        [],
        description="ETL tasks whose latest run has this status: `PENDING`, `STARTED`, `SUCCESS`, or "
        "`FAILURE`. `null` matches tasks that have never run.",
    )
    min_latest_run_started_at: ISODatetime | None = Query(
        None, description="ETL tasks whose latest run started at or after this RFC 3339 date-time."
    )
    max_latest_run_started_at: ISODatetime | None = Query(
        None, description="ETL tasks whose latest run started at or before this RFC 3339 date-time."
    )
    min_latest_run_finished_at: ISODatetime | None = Query(
        None, description="ETL tasks whose latest run finished at or after this RFC 3339 date-time."
    )
    max_latest_run_finished_at: ISODatetime | None = Query(
        None, description="ETL tasks whose latest run finished at or before this RFC 3339 date-time."
    )


class EtlTaskResponse(BaseGetResponse, EtlTaskFields, ItemId):
    status: TaskStatus = "Unknown"
    workspace_id: uuid.UUID = Field(
        ..., validation_alias=AliasChoices("workspaceId", AliasPath("data_connection", "workspace_id"))
    )
    data_connection_id: uuid.UUID
    schedule: ScheduleResponse | None = None
    latest_run: TaskRunResponse | None = None
    mapping_count: int = 0

    @staticmethod
    def resolve_schedule(obj):
        return resolve_schedule(obj)

    @staticmethod
    def resolve_latest_run(obj):
        return resolve_latest_run(obj)


class EtlTaskPostBody(BasePostBody, EtlTaskFields):
    uid: uuid.UUID | Unset = Field(Unset, alias="id")
    data_connection_id: uuid.UUID
    schedule: SchedulePostBody | None = None


class EtlTaskPatchBody(BasePatchBody, EtlTaskFields):
    schedule: SchedulePatchBody | None = None
