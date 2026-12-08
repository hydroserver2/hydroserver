from typing import Annotated, Literal, Optional
from ninja import Query
from pydantic import BeforeValidator, WithJsonSchema
from interfaces.api.schemas import (
    BaseGetResponse,
    BasePostBody,
    PaginatedQueryParameters,
)
from interfaces.api.schemas.base import ItemId, sortby_array_schema, split_sortby

LinkedResourceSource = Literal["file", "link"]
MonitoringSiteLinkedResourceSort = Literal["name", "-name", "type", "-type"]


class LinkedResourceQueryParameters(PaginatedQueryParameters):
    type: list[str] = Query(
        [],
        description="Linked resources of this type. Matches `name` in `linked-resource-types`.",
    )


class MonitoringSiteLinkedResourceQueryParameters(LinkedResourceQueryParameters):
    q: Optional[str] = Query(None, description="Search resource names and descriptions.")
    source: list[LinkedResourceSource] = Query(
        [], description="Filter by uploaded files or external links."
    )
    sortby: Annotated[
        Optional[list[MonitoringSiteLinkedResourceSort]],
        BeforeValidator(split_sortby),
        WithJsonSchema(sortby_array_schema(MonitoringSiteLinkedResourceSort)),
    ] = Query([], description="Select one or more fields to sort the response by.")


class LinkedResourceGetResponse(BaseGetResponse, ItemId):
    name: str
    description: Optional[str] = None
    type: str
    link: str


class MonitoringSiteLinkedResourceGetResponse(LinkedResourceGetResponse):
    source: LinkedResourceSource

    @staticmethod
    def resolve_source(obj):
        return "file" if obj.file else "link"


class LinkedResourcePostBody(BasePostBody):
    name: str
    description: Optional[str] = None
    type: str
