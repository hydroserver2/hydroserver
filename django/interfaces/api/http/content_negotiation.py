import inspect
import re

from dataclasses import dataclass
from functools import wraps
from typing import Callable, Optional

from django.http import HttpRequest, HttpResponseBase
from django.utils.cache import patch_vary_headers
from ninja.errors import HttpError
from ninja.operation import Operation

from interfaces.api.collections import CollectionDefinition, get_collection
from interfaces.api.formats import Format, collection_formats
from interfaces.api.formats.profiles import Profile, collection_profiles, has_profiles, resolve_profile
from interfaces.api.http.errors import BadRequestError, NotAcceptableError

FORMAT_PARAM = "f"
PROFILE_PARAM = "profile"
INCLUDE_PARAM = "include"
LIMIT_PARAM = "limit"
ITEMS_PATH = re.compile(r"(?:^|/)collections/(?P<collection_id>[^/]+)/items(?P<item>/[^/]+)?/?$")


@dataclass(frozen=True)
class ItemsRoute:
    """A route to a registered collection's items, or to one of its items."""

    collection: CollectionDefinition
    is_item: bool


def items_route(path: str) -> Optional[ItemsRoute]:
    """The collection items or item route the path addresses, if any."""

    match = ITEMS_PATH.search(path)
    collection = get_collection(match["collection_id"]) if match else None

    return ItemsRoute(collection, is_item=match["item"] is not None) if collection is not None else None


def negotiated_query_params(request: HttpRequest) -> frozenset[str]:
    """The query parameters negotiate_format read on the request rather than the view."""

    return getattr(request, "negotiated_params", frozenset())


def response_required_fields(request: HttpRequest) -> frozenset[str]:
    """The item fields the media type of the response's negotiated format requires, if any."""

    response_format = getattr(request, "response_format", None)
    collection = getattr(request, "response_collection", None)

    return response_format.required_fields(collection) if response_format and collection else frozenset()


def negotiate(request: HttpRequest, collection: CollectionDefinition) -> Format:
    """
    Selects the response format from the f parameter, then the Accept header, then the collection's default.
    """

    formats = collection_formats(collection)

    if FORMAT_PARAM in request.GET:
        requested = request.GET[FORMAT_PARAM]
        selected = next((fmt for fmt in formats if fmt.key == requested), None)

        if selected is None:
            raise BadRequestError(
                f"Unsupported format '{requested}'. Allowed: {', '.join(fmt.key for fmt in formats)}."
            )

        return selected

    if not request.headers.get("Accept", "").strip():
        return formats[0]

    media_type = request.get_preferred_type([fmt.media_type for fmt in formats])

    if media_type is None:
        raise NotAcceptableError(
            "None of the media types in the Accept header are available. "
            f"Available: {', '.join(fmt.media_type for fmt in formats)}."
        )

    return next(fmt for fmt in formats if fmt.media_type == media_type)


def negotiate_profile(
    request: HttpRequest, collection: CollectionDefinition, fmt: Format, item: bool = False
) -> Optional[Profile]:
    """
    Selects the response profile: the first requested profile that the format supports for the collection.
    Requested profiles the format doesn't support are ignored rather than rejected, and without a profile
    the response is in the format's standard representation.
    """

    supported = collection_profiles(collection, fmt.key, item)
    if not supported:
        return None

    requested = [value.strip() for raw in request.GET.getlist(PROFILE_PARAM) for value in raw.split(",")]
    selected = (resolve_profile(value) for value in requested if value)

    return next((profile for profile in selected if profile in supported), None)


def is_valid_limit(value: Optional[str]) -> bool:
    """Whether a limit parameter value is absent or a non-negative integer, as the views accept."""

    if value is None:
        return True

    try:
        return int(value) >= 0
    except ValueError:
        return False


def negotiate_format(run: Callable[..., HttpResponseBase]) -> Callable[..., HttpResponseBase]:
    """
    Ninja view-mode decorator that negotiates the response format of GET requests to collection items, and the
    profile of requests to collections with profiles for them. It stores them on the request as response_format,
    which create_response encodes the response with, and response_profile, which views shape the response by. The
    collection the request is for, and the query parameters negotiation read are stored too (response_collection,
    negotiated_params), so the rest of the request doesn't look them up again. A format that writes included
    resources only under one profile (Format.includes_profile) has the include parameter dropped otherwise, so the
    view resolves nothing it won't write. A format that describes another format's documents rather than representing
    the items (Format.describes) needs none of them: include is dropped, and limit is set to 0 for a page of items.

    Registered after reject_unknown_query_params, so it runs first, and a bad format is reported before
    authentication or query parameter validation.
    """

    operation = getattr(inspect.unwrap(run), "__self__", None)
    if not isinstance(operation, Operation):
        raise TypeError("negotiate_format must be registered with mode='view'.")

    @wraps(run)
    def wrapper(request: HttpRequest, **kwargs) -> HttpResponseBase:
        route = items_route(request.path_info) if request.method == "GET" else None

        if route is None:
            return run(request, **kwargs)

        collection = route.collection

        try:
            request.response_format = negotiate(request, collection)
        except HttpError as error:
            response = operation.api.create_response(request, {"message": error.message}, status=error.status_code)
            patch_vary_headers(response, ["Accept"])
            return response

        negotiates_profile = has_profiles(collection, route.is_item)
        request.response_collection = collection
        request.negotiated_params = frozenset({FORMAT_PARAM, PROFILE_PARAM} if negotiates_profile else {FORMAT_PARAM})
        request.response_profile = (
            negotiate_profile(request, collection, request.response_format, route.is_item)
            if negotiates_profile
            else None
        )

        includes_profile = request.response_format.includes_profile
        if includes_profile is not None and getattr(request.response_profile, "key", None) != includes_profile:
            request.GET = request.GET.copy()
            request.GET.pop(INCLUDE_PARAM, None)

        if not request.response_format.representation:
            # The view still runs, so authentication and parameter validation work as they do for the described
            # format. An invalid limit is left for the view to reject.
            request.GET = request.GET.copy()
            request.GET.pop(INCLUDE_PARAM, None)
            if not route.is_item and is_valid_limit(request.GET.get(LIMIT_PARAM)):
                request.GET[LIMIT_PARAM] = "0"

        return run(request, **kwargs)

    return wrapper
