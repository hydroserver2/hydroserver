import uuid

from typing import Optional
from ninja import Router, Path, Query, File, Form
from ninja.files import UploadedFile
from django.db import transaction

from core.web.models import SiteTypeIcon
from interfaces.auth.security import session_auth, oidc_data_read_auth, oidc_data_write_auth, oidc_task_read_auth, apikey_auth, basic_auth, anonymous_auth
from interfaces.api.http.request import HydroServerHttpRequest
from interfaces.api.services.sta import MonitoringSiteAPIService
from interfaces.api.schemas import (
    MonitoringSiteMarkerResponse,
    MonitoringSiteMarkerQueryParameters,
    SiteTypeIconResponse,
    MonitoringSiteMapSummaryResponse,
    MonitoringSiteMapSummaryQueryParameters,
    MonitoringSiteResponse,
    MonitoringSiteTaskSummaryResponse,
    MonitoringSiteTaskSummaryQueryParameters,
    MonitoringSitePostBody,
    MonitoringSitePatchBody,
    MonitoringSiteQueryParameters,
    MonitoringSiteItemQueryParameters,
    LinkedResourcePostBody,
    PaginatedResponse,
    ItemResponse,
    CreatedResponse,
)
from interfaces.api.schemas.sta.linked_resource import (
    MonitoringSiteLinkedResourceGetResponse,
    MonitoringSiteLinkedResourceQueryParameters,
)

monitoring_site_router = Router(tags=["Monitoring Sites"])
monitoring_site_service = MonitoringSiteAPIService()


@monitoring_site_router.get(
    "/items",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: PaginatedResponse[MonitoringSiteResponse],
        401: str,
    },
    by_alias=True,
)
def get_monitoring_sites(
    request: HydroServerHttpRequest,
    query: Query[MonitoringSiteQueryParameters],
):
    """
    Get public monitoring sites and monitoring sites associated with the authenticated user.
    """

    return 200, monitoring_site_service.list(
        principal=request.principal,
        offset=query.offset,
        limit=query.limit,
        sortby=query.sortby,
        bbox=query.bbox,
        datetime_interval=query.datetime,
        filtering=query.dict(exclude_unset=True),
        include=query.include,
    )


@monitoring_site_router.get(
    "/markers",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: list[MonitoringSiteMarkerResponse],
        401: str,
    },
    by_alias=True,
)
def get_monitoring_site_markers(
    request: HydroServerHttpRequest,
    query: Query[MonitoringSiteMarkerQueryParameters],
):
    """
    Get map marker data for monitoring sites, for HydroServer's web apps.
    """

    return 200, monitoring_site_service.list_markers(
        principal=request.principal,
        bbox=query.bbox,
        filtering=query.dict(exclude_unset=True),
    )


@monitoring_site_router.get(
    "/site-summaries",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: list[MonitoringSiteMapSummaryResponse],
        401: str,
    },
    by_alias=True,
)
def get_monitoring_site_summaries(
    request: HydroServerHttpRequest,
    query: Query[MonitoringSiteMapSummaryQueryParameters],
):
    """
    Get summary data for monitoring sites, for HydroServer's web apps.
    """

    return 200, monitoring_site_service.list_site_summaries(
        principal=request.principal,
        filtering=query.dict(exclude_unset=True),
    )


@monitoring_site_router.get(
    "/task-summaries",
    auth=[session_auth, oidc_task_read_auth, apikey_auth, basic_auth],
    response={
        200: list[MonitoringSiteTaskSummaryResponse],
        401: str,
    },
    by_alias=True,
)
def get_monitoring_site_task_summaries(
    request: HydroServerHttpRequest,
    query: Query[MonitoringSiteTaskSummaryQueryParameters],
):
    """
    Get task counts for monitoring sites, for HydroServer's web apps.
    """

    return 200, monitoring_site_service.list_task_summaries(
        principal=request.principal,
        workspace_id=query.workspace_id or None,
        type=query.type or None,
    )


@monitoring_site_router.post(
    "/items",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        201: CreatedResponse,
        400: str,
        401: str,
        409: str,
    },
    by_alias=True,
)
@transaction.atomic
def create_monitoring_site(
    request: HydroServerHttpRequest,
    data: MonitoringSitePostBody,
):
    """
    Create a new monitoring site.
    """

    return 201, monitoring_site_service.create(principal=request.principal, data=data)


@monitoring_site_router.get(
    "/tags/keys",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: dict[str, list[str]],
        401: str,
    },
)
def get_monitoring_site_tag_keys(
    request: HydroServerHttpRequest,
    workspace_id: Optional[uuid.UUID] = Query(
        None, alias="workspaceId", description="Only tags of monitoring sites in this workspace."
    ),
    monitoring_site_id: Optional[uuid.UUID] = Query(
        None, alias="monitoringSiteId", description="Only the tags of this monitoring site."
    ),
):
    """
    Get the tag keys and values used by monitoring sites, for HydroServer's web apps.
    """

    return 200, monitoring_site_service.get_tag_keys(
        principal=request.principal,
        workspace_id=workspace_id,
        monitoring_site_id=monitoring_site_id,
    )


@monitoring_site_router.get(
    "/site-type-icons",
    response={200: list[SiteTypeIconResponse]},
    by_alias=True,
)
def get_site_type_icons(request: HydroServerHttpRequest):
    """
    Get the icon for each monitoring site type, for HydroServer's web apps.
    """

    return 200, SiteTypeIcon.objects.values("icon", "site_types")


@monitoring_site_router.get(
    "/items/{monitoring_site_id}",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: ItemResponse[MonitoringSiteResponse],
        401: str,
        403: str,
    },
    by_alias=True,
)
def get_monitoring_site(
    request: HydroServerHttpRequest,
    monitoring_site_id: Path[uuid.UUID],
    query: Query[MonitoringSiteItemQueryParameters],
):
    """
    Get a monitoring site.
    """

    return 200, monitoring_site_service.get(
        principal=request.principal, uid=monitoring_site_id,
        include=query.include, properties=query.properties,
    )


@monitoring_site_router.patch(
    "/items/{monitoring_site_id}",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        204: None,
        400: str,
        401: str,
        403: str,
    },
    by_alias=True,
)
@transaction.atomic
def update_monitoring_site(
    request: HydroServerHttpRequest,
    monitoring_site_id: Path[uuid.UUID],
    data: MonitoringSitePatchBody,
):
    """
    Update a monitoring site.
    """

    monitoring_site_service.update(
        principal=request.principal,
        uid=monitoring_site_id,
        data=data,
    )

    return 204, None


@monitoring_site_router.delete(
    "/items/{monitoring_site_id}",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        204: None,
        401: str,
        403: str,
    },
    by_alias=True,
)
@transaction.atomic
def delete_monitoring_site(request: HydroServerHttpRequest, monitoring_site_id: Path[uuid.UUID]):
    """
    Delete a monitoring site.
    """

    return 204, monitoring_site_service.delete(principal=request.principal, uid=monitoring_site_id)


@monitoring_site_router.get(
    "/items/{monitoring_site_id}/linked-resources",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: PaginatedResponse[MonitoringSiteLinkedResourceGetResponse],
        401: str,
        403: str,
    },
    by_alias=True,
)
def get_monitoring_site_linked_resources(
    request: HydroServerHttpRequest,
    monitoring_site_id: Path[uuid.UUID],
    query: Query[MonitoringSiteLinkedResourceQueryParameters],
):
    """
    Get the files and links attached to a monitoring site.
    """

    return 200, monitoring_site_service.get_linked_resources(
        principal=request.principal,
        uid=monitoring_site_id,
        offset=query.offset,
        limit=query.limit,
        filtering=query.dict(exclude_unset=True),
    )


@monitoring_site_router.post(
    "/items/{monitoring_site_id}/linked-resources",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        201: CreatedResponse,
        400: str,
        401: str,
        403: str,
        409: str,
        413: str,
    },
    by_alias=True,
)
def add_monitoring_site_linked_resource(
    request: HydroServerHttpRequest,
    monitoring_site_id: Path[uuid.UUID],
    name: str = Form(..., min_length=1),
    description: Optional[str] = Form(None),
    type: str = Form(..., min_length=1),
    file: Optional[UploadedFile] = File(None),
    link: Optional[str] = Form(None),
):
    """
    Add a file or link to a monitoring site as multipart form data.
    """

    return 201, monitoring_site_service.add_linked_resource(
        principal=request.principal,
        uid=monitoring_site_id,
        file=file,
        link=link,
        data=LinkedResourcePostBody(
            name=name,
            description=description,
            type=type,
        )
    )


@monitoring_site_router.get(
    "/items/{monitoring_site_id}/linked-resources/{linked_resource_id}",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: ItemResponse[MonitoringSiteLinkedResourceGetResponse],
        401: str,
        403: str,
        404: str,
    },
    by_alias=True,
)
def get_monitoring_site_linked_resource(
    request: HydroServerHttpRequest,
    monitoring_site_id: Path[uuid.UUID],
    linked_resource_id: Path[uuid.UUID],
):
    """
    Get a file or link attached to a monitoring site.
    """

    return 200, {
        "data": monitoring_site_service.get_linked_resource(
            principal=request.principal,
            uid=monitoring_site_id,
            linked_resource_id=linked_resource_id,
        )
    }


@monitoring_site_router.patch(
    "/items/{monitoring_site_id}/linked-resources/{linked_resource_id}",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        204: None,
        400: str,
        401: str,
        403: str,
        404: str,
        409: str,
        413: str,
    },
    by_alias=True,
)
def update_monitoring_site_linked_resource(
    request: HydroServerHttpRequest,
    monitoring_site_id: Path[uuid.UUID],
    linked_resource_id: Path[uuid.UUID],
    name: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    type: Optional[str] = Form(None),
    file: Optional[UploadedFile] = File(None),
    link: Optional[str] = Form(None),
):
    """
    Update a monitoring site's linked resource as multipart form data.
    """

    monitoring_site_service.update_linked_resource(
        principal=request.principal,
        uid=monitoring_site_id,
        linked_resource_id=linked_resource_id,
        name=name,
        description=description,
        type=type,
        file=file,
        link=link,
    )

    return 204, None


@monitoring_site_router.delete(
    "/items/{monitoring_site_id}/linked-resources/{linked_resource_id}",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        204: None,
        401: str,
        403: str,
        404: str,
    },
    by_alias=True,
)
def remove_monitoring_site_linked_resource(
    request: HydroServerHttpRequest,
    monitoring_site_id: Path[uuid.UUID],
    linked_resource_id: Path[uuid.UUID],
):
    """
    Remove a file or link from a monitoring site.
    """

    return 204, monitoring_site_service.remove_linked_resource(
        principal=request.principal,
        uid=monitoring_site_id,
        linked_resource_id=linked_resource_id,
    )
