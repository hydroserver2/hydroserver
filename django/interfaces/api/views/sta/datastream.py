import uuid

from typing import Optional
from urllib.parse import urlencode
from ninja import Router, Path, Query, File, Form
from ninja.files import UploadedFile
from django.db import transaction

from interfaces.auth.security import session_auth, oidc_data_read_auth, oidc_data_write_auth, apikey_auth, basic_auth, anonymous_auth
from interfaces.api.formats.profiles import PROFILES
from interfaces.api.http.links import build_api_url, link_header
from interfaces.api.http.request import HydroServerHttpRequest
from interfaces.api.services.sta import DatastreamAPIService
from interfaces.api.schemas import (
    DatastreamVisualizationBootstrapQueryParameters,
    DatastreamVisualizationBootstrapResponse,
    DatastreamResponse,
    DatastreamQueryParameters,
    DatastreamItemQueryParameters,
    DatastreamPostBody,
    DatastreamPatchBody,
    LinkedResourceQueryParameters,
    LinkedResourceGetResponse,
    LinkedResourcePostBody,
    PaginatedResponse,
    ItemResponse,
    CreatedResponse,
)

datastream_router = Router(tags=["Datastreams"])
datastream_service = DatastreamAPIService()


@datastream_router.get(
    "/items",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: PaginatedResponse[DatastreamResponse],
        401: str,
    },
    by_alias=True,
)
def get_datastreams(
    request: HydroServerHttpRequest,
    query: Query[DatastreamQueryParameters],
):
    """
    Get public datastreams and datastreams associated with the authenticated user.
    """

    return 200, datastream_service.list(
        principal=request.principal,
        offset=query.offset,
        limit=query.limit,
        sortby=query.sortby,
        filtering=query.dict(exclude_unset=True),
        include=query.include,
        bbox=query.bbox,
        datetime_interval=query.datetime,
    )


@datastream_router.get(
    "/visualization-bootstrap",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: DatastreamVisualizationBootstrapResponse,
        401: str,
    },
    by_alias=True,
)
def get_datastream_visualization_bootstrap(
    request: HydroServerHttpRequest,
    query: Query[DatastreamVisualizationBootstrapQueryParameters],
):
    """
    Get datastream metadata for HydroServer's data visualization page.
    """

    return 200, datastream_service.list_visualization_bootstrap(
        principal=request.principal,
        filtering=query.dict(exclude_unset=True),
    )


@datastream_router.post(
    "/items",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        201: CreatedResponse,
        400: str,
        401: str,
        403: str,
        409: str,
    },
    by_alias=True,
)
@transaction.atomic
def create_datastream(
    request: HydroServerHttpRequest,
    data: DatastreamPostBody,
):
    """
    Create a new datastream.
    """

    return 201, datastream_service.create(principal=request.principal, data=data)


@datastream_router.get(
    "/tags/keys",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: dict[str, list[str]],
        401: str,
    },
)
def get_datastream_tag_keys(
    request: HydroServerHttpRequest,
    workspace_id: Optional[uuid.UUID] = Query(
        None, alias="workspaceId", description="Only tags of datastreams in this workspace."
    ),
    datastream_id: Optional[uuid.UUID] = Query(
        None, alias="datastreamId", description="Only the tags of this datastream."
    ),
):
    """
    Get the tag keys and values used by datastreams, for HydroServer's web apps.
    """

    return 200, datastream_service.get_tag_keys(
        principal=request.principal,
        workspace_id=workspace_id,
        datastream_id=datastream_id,
    )


@datastream_router.get(
    "/items/{datastream_id}",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: ItemResponse[DatastreamResponse],
        401: str,
        403: str,
    },
    by_alias=True,
)
def get_datastream(
    request: HydroServerHttpRequest,
    datastream_id: Path[uuid.UUID],
    query: Query[DatastreamItemQueryParameters],
):
    """
    Get a datastream.
    """

    return 200, datastream_service.get(
        principal=request.principal, uid=datastream_id, include=query.include
    )


@datastream_router.patch(
    "/items/{datastream_id}",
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
def update_datastream(
    request: HydroServerHttpRequest,
    datastream_id: Path[uuid.UUID],
    data: DatastreamPatchBody,
):
    """
    Update a datastream.
    """

    datastream_service.update(
        principal=request.principal,
        uid=datastream_id,
        data=data,
    )

    return 204, None


@datastream_router.delete(
    "/items/{datastream_id}",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        204: None,
        401: str,
        403: str,
    },
    by_alias=True,
)
@transaction.atomic
def delete_datastream(request: HydroServerHttpRequest, datastream_id: Path[uuid.UUID]):
    """
    Delete a datastream.
    """

    return 204, datastream_service.delete(
        principal=request.principal, uid=datastream_id
    )


@datastream_router.get(
    "/items/{datastream_id}/linked-resources",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: PaginatedResponse[LinkedResourceGetResponse],
        401: str,
        403: str,
    },
    by_alias=True,
)
def get_datastream_linked_resources(
    request: HydroServerHttpRequest,
    datastream_id: Path[uuid.UUID],
    query: Query[LinkedResourceQueryParameters],
):
    """
    Get the files and links attached to a datastream.
    """

    return 200, datastream_service.get_linked_resources(
        principal=request.principal,
        uid=datastream_id,
        offset=query.offset,
        limit=query.limit,
        filtering=query.dict(exclude_unset=True),
    )


@datastream_router.post(
    "/items/{datastream_id}/linked-resources",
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
def add_datastream_linked_resource(
    request: HydroServerHttpRequest,
    datastream_id: Path[uuid.UUID],
    name: str = Form(..., min_length=1),
    description: Optional[str] = Form(None),
    type: str = Form(..., min_length=1),
    file: Optional[UploadedFile] = File(None),
    link: Optional[str] = Form(None),
):
    """
    Add a file or link to a datastream as multipart form data.
    """

    return 201, datastream_service.add_linked_resource(
        principal=request.principal,
        uid=datastream_id,
        file=file,
        link=link,
        data=LinkedResourcePostBody(
            name=name,
            description=description,
            type=type,
        )
    )


@datastream_router.get(
    "/items/{datastream_id}/linked-resources/{linked_resource_id}",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={
        200: ItemResponse[LinkedResourceGetResponse],
        401: str,
        403: str,
        404: str,
    },
    by_alias=True,
)
def get_datastream_linked_resource(
    request: HydroServerHttpRequest,
    datastream_id: Path[uuid.UUID],
    linked_resource_id: Path[uuid.UUID],
):
    """
    Get a file or link attached to a datastream.
    """

    return 200, {
        "data": datastream_service.get_linked_resource(
            principal=request.principal,
            uid=datastream_id,
            linked_resource_id=linked_resource_id,
        )
    }


@datastream_router.patch(
    "/items/{datastream_id}/linked-resources/{linked_resource_id}",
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
def update_datastream_linked_resource(
    request: HydroServerHttpRequest,
    datastream_id: Path[uuid.UUID],
    linked_resource_id: Path[uuid.UUID],
    name: Optional[str] = Form(None),
    description: Optional[str] = Form(None),
    type: Optional[str] = Form(None),
    file: Optional[UploadedFile] = File(None),
    link: Optional[str] = Form(None),
):
    """
    Update a datastream's linked resource as multipart form data.
    """

    datastream_service.update_linked_resource(
        principal=request.principal,
        uid=datastream_id,
        linked_resource_id=linked_resource_id,
        name=name,
        description=description,
        type=type,
        file=file,
        link=link,
    )

    return 204, None


@datastream_router.delete(
    "/items/{datastream_id}/linked-resources/{linked_resource_id}",
    auth=[session_auth, oidc_data_write_auth, apikey_auth, basic_auth],
    response={
        204: None,
        401: str,
        403: str,
        404: str,
    },
    by_alias=True,
)
def remove_datastream_linked_resource(
    request: HydroServerHttpRequest,
    datastream_id: Path[uuid.UUID],
    linked_resource_id: Path[uuid.UUID],
):
    """
    Remove a file or link from a datastream.
    """

    return 204, datastream_service.remove_linked_resource(
        principal=request.principal,
        uid=datastream_id,
        linked_resource_id=linked_resource_id,
    )


@datastream_router.get(
    "/items/{datastream_id}/csv",
    auth=[session_auth, oidc_data_read_auth, apikey_auth, basic_auth, anonymous_auth],
    response={200: None, 403: str, 404: str},
    deprecated=True,
)
def get_datastream_csv(request: HydroServerHttpRequest, datastream_id: Path[uuid.UUID]):
    """
    Download a datastream's observations and metadata as a CSV file. Deprecated: download the datastream's
    observations with f=csv and the annotated profile instead.
    """

    response = datastream_service.get_csv(principal=request.principal, uid=datastream_id)
    query = urlencode(
        {
            "datastreamId": datastream_id,
            "f": "csv",
            "profile": PROFILES["annotated"].uri,
            "include": "datastream.monitoringSite,datastream.method,datastream.observedProperty,datastream.unit,"
            "datastream.processingLevel,datastream.zUnit,workspace.owner",
        },
        safe=",:/",
    )
    successor = build_api_url(f"collections/observations/items?{query}")
    response["Link"] = link_header([{"href": successor, "rel": "successor-version", "type": "text/csv"}])

    return response
