import uuid

from typing import Optional, Literal, Annotated, cast
from pydantic import EmailStr, BeforeValidator, WithJsonSchema
from pydantic.alias_generators import to_camel
from ninja import Schema, Field, Query

from interfaces.api.schemas import (
    IncludePaths,
    BaseGetResponse,
    BasePostBody,
    BasePatchBody,
    BaseQueryParameters,
    CollectionQueryParameters,
    ExtentQueryParameters,
    UserContactResponse,
    RoleResponse,
    split_comma_separated,
    comma_array_schema,
    split_sortby,
    sortby_array_schema,
    QueryBool,
)
from interfaces.api.schemas.base import ItemId, NewItemId


class WorkspaceFields(Schema):
    name: str = Field(..., max_length=255)
    is_private: bool


WORKSPACE_INCLUDE_RELATIONS = {
    "owner": {
        "path": "owner",
        "bucket": "owners",
        "response_schema": UserContactResponse,
        "serialized": True,
    },
    "pendingTransferTo": {
        "path": "pending_transfer_to",
        "bucket": "pendingTransferRecipients",
        "response_schema": UserContactResponse,
        "nested": False,
    },
    "collaboratorRole": {
        "path": "collaborator_role",
        "bucket": "collaboratorRoles",
        "response_schema": RoleResponse,
        "nested": False,
        "filtered": False,
    },
}

_sortby_fields = (
    "name",
    "isPrivate",
)
WorkspaceSortByFields = Literal[
    *_sortby_fields, *[f"-{f}" for f in _sortby_fields]
]

_property_fields = (
    "id",
    "ownerEmail",
    "pendingTransferToEmail",
    "collaboratorRoleId",
    *(to_camel(name) for name in cast(dict, WorkspaceFields.model_fields)),  # noqa
)
WorkspacePropertyName = Literal[*_property_fields]


class WorkspaceFilterFields(Schema):
    properties: Annotated[
        Optional[list[WorkspacePropertyName]],
        BeforeValidator(split_comma_separated),
        WithJsonSchema(comma_array_schema(WorkspacePropertyName)),
    ] = Query(
        None,
        description="Comma-separated list of properties to include in the response. "
        "All properties are returned if omitted.",
    )
    include: Annotated[
        Optional[list[str]],
        BeforeValidator(split_comma_separated),
        IncludePaths(WORKSPACE_INCLUDE_RELATIONS),
    ] = Query(
        None,
        description="Comma-separated list of related resources to include in the response.",
    )


class WorkspaceItemQueryParameters(WorkspaceFilterFields, BaseQueryParameters):
    pass


class WorkspaceQueryParameters(WorkspaceFilterFields, CollectionQueryParameters, ExtentQueryParameters):
    sortby: Annotated[
        Optional[list[WorkspaceSortByFields]],
        BeforeValidator(split_sortby),
        WithJsonSchema(sortby_array_schema(WorkspaceSortByFields)),
    ] = Query([], description="Select one or more fields to sort the response by.")
    q: Optional[str] = Query(
        None,
        description="Full-text search query. Comma-separated terms are combined with OR; "
        "whitespace-separated words within a term are combined with AND.",
    )
    is_associated: Optional[QueryBool] = Query(
        None,
        description="`true` returns only the workspaces you own, collaborate on, or have a pending transfer "
        "to. For a service account, that's its own workspace. `false` doesn't filter.",
    )
    is_private: Optional[QueryBool] = Query(
        None, description="`true` returns only private workspaces, and `false` only public ones."
    )


class WorkspaceProperties(BaseGetResponse, WorkspaceFields):
    owner_email: str
    pending_transfer_to_email: Optional[str] = None
    collaborator_role_id: Optional[uuid.UUID] = None

    @staticmethod
    def resolve_owner_email(obj):
        if hasattr(obj, "owner_email"):
            return obj.owner_email

        return obj.owner.email

    @staticmethod
    def resolve_pending_transfer_to_email(obj):
        if hasattr(obj, "pending_transfer_to_email"):
            return obj.pending_transfer_to_email

        recipient = getattr(obj, "pending_transfer_to", None)

        return recipient.email if recipient else None

    @staticmethod
    def resolve_collaborator_role_id(obj):
        if hasattr(obj, "collaborator_role_id"):
            return obj.collaborator_role_id

        role = getattr(obj, "collaborator_role", None)

        return role.id if role else None


class WorkspaceResponse(WorkspaceProperties, ItemId):
    pass


class WorkspacePostBody(BasePostBody, WorkspaceFields, NewItemId):
    pass


class WorkspacePatchBody(BasePatchBody, WorkspaceFields):
    pass


class WorkspaceTransferBody(BasePostBody):
    new_owner: EmailStr
