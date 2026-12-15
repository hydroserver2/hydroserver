import copy
import uuid

from functools import cached_property
from typing import Optional, Any, Union, Annotated, Generic, Iterator, Literal, TypeVar, get_args, get_origin
from django.utils.module_loading import import_string
from ninja import Schema, Query
from ninja.schema import DjangoGetter
from pydantic.alias_generators import to_camel, to_snake
from pydantic_core import core_schema
from pydantic import (
    AfterValidator,
    AliasGenerator,
    AliasChoices,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    GetCoreSchemaHandler,
    GetJsonSchemaHandler,
    ModelWrapValidatorHandler,
    ValidationInfo,
    field_validator,
    model_serializer,
    model_validator,
    SerializationInfo,
    WithJsonSchema,
)

from core.types import Unset
from interfaces.api.http.content_negotiation import response_required_fields
from interfaces.api.http.links import (
    Link,
    build_alternate_links,
    build_collection_link,
    build_describedby_link,
    build_page_links,
    build_profile_link,
    build_self_link,
    get_request,
)

MAX_LIMIT = 100000
NULL_QUERY_VALUE = "null"

T = TypeVar("T")

TITLE_WORDS = {"id": "ID", "url": "URL", "etl": "ETL", "min": "Minimum", "max": "Maximum", "auth": "Authorization"}


def human_title(name: str, *_: Any) -> str:
    """
    A readable title for a snake_case or camelCase name, e.g. noDataValue as No Data Value, and isPrivate as Private.
    Response schemas use it as their field_title_generator, so fields without an explicit title get one.
    """

    words = to_snake(name).split("_")
    if len(words) > 1 and words[0] == "is":
        words = words[1:]

    return " ".join(TITLE_WORDS.get(word, word.capitalize()) for word in words)


def singular(word: str) -> str:
    """The singular of a plural noun, or of a title ending in one, by the rules the names of include buckets follow."""

    if word.endswith("ies"):
        return word[:-3] + "y"
    if word.endswith(("uses", "sses", "xes")):
        return word[:-2]

    return word.removesuffix("s")


base_alias_generator = AliasGenerator(
    serialization_alias=lambda field_name: to_camel(field_name),
    validation_alias=lambda field_name: AliasChoices(to_camel(field_name), field_name),
)


def split_comma_separated(value: Any) -> Optional[list[str]]:
    """
    Splits a given input into a list of non-empty, comma-separated strings.

    If the input is a string or an iterable, this function splits the elements
    by commas, trims any leading or trailing whitespaces, and filters out
    empty strings. Returns None if the input is None.
    """

    if value is None:
        return None

    parts = [value] if isinstance(value, str) else list(value)
    result: list[str] = []

    for part in parts:
        result.extend(p.strip() for p in part.split(",") if p.strip())

    return result


def split_sortby(value: Any) -> Optional[list[str]]:
    """
    Splits sortby values like split_comma_separated and drops a leading '+', which means
    ascending, the same as no prefix (OGC API - Features Part 8 Req 5). An unencoded '+' arrives
    as a space, which the split already trims.
    """

    fields = split_comma_separated(value)

    if fields is None:
        return None

    return [
        field[1:] if field.startswith("+") and field[1:2] not in ("+", "-") else field
        for field in fields
    ]


def parse_query_bool(value: Any) -> Any:
    """Accepts only the lowercase strings 'true' and 'false' for a boolean query parameter."""

    if isinstance(value, bool):
        return value

    if value == "true":
        return True
    if value == "false":
        return False

    raise ValueError("Boolean query parameters must be 'true' or 'false'")


def clamp_limit(value: Optional[int]) -> Optional[int]:
    """Caps a page size at MAX_LIMIT."""

    return value if value is None else min(value, MAX_LIMIT)


def accepts_null(annotation: Any) -> bool:
    """Returns whether a query parameter's type admits the value 'null'."""

    if get_origin(annotation) is Literal:
        return NULL_QUERY_VALUE in get_args(annotation)

    return any(accepts_null(arg) for arg in get_args(annotation))


def comma_array_schema(literal_type: Any) -> dict:
    """
    Generates a JSON schema for an array of strings based on a given Python Literal type.

    This function is used to create a schema that defines an array of strings, where each string
    in the array is restricted to a specific predefined set of values, as determined by the provided
    Literal type.
    """

    return {
        "type": "array",
        "items": {"type": "string", "enum": list(get_args(literal_type))},
        "style": "form",
        "explode": False,
    }


INCLUDE_MAX_DEPTH = 3
INCLUDE_BUCKETS_KEY = "x-include-buckets"


class IncludePaths:
    """
    Annotation for an include parameter: validates its relationship paths (JSON:API, e.g. datastream.unit) against a
    collection's include relations, and documents them as the parameter's enum, with the buckets they return under
    INCLUDE_BUCKETS_KEY for the response's included resources. A relation names the include
    relations of the resources it returns by import path ("includes"), so the paths are generated on first use: up to
    INCLUDE_MAX_DEPTH steps, leaving out steps back to a resource type already in the path, and relations marked
    "nested": False after the first step.
    """

    registry: list["IncludePaths"] = []

    def __init__(self, relations: dict):
        self.relations = relations
        IncludePaths.registry.append(self)

    @cached_property
    def paths(self) -> dict[str, dict]:
        """The allowed paths, each with the relation it ends on."""

        def walk(relations: dict, prefix: str, seen: tuple[dict, ...]) -> Iterator[tuple[str, dict]]:
            for name, config in relations.items():
                target = import_string(config["includes"]) if "includes" in config else None
                if (prefix and config.get("nested") is False) or any(target is visited for visited in seen):
                    continue

                yield f"{prefix}{name}", config

                if target is not None and prefix.count(".") + 1 < INCLUDE_MAX_DEPTH:
                    yield from walk(target, f"{prefix}{name}.", (*seen, target))

        return dict(walk(self.relations, "", (self.relations,)))

    def __get_pydantic_core_schema__(self, source: Any, handler: GetCoreSchemaHandler) -> core_schema.CoreSchema:
        def validate(value: Optional[list[str]]) -> Optional[list[str]]:
            unknown = [path for path in value or () if path not in self.paths]
            if unknown:
                raise ValueError(f"Unsupported include paths: {', '.join(unknown)}.")

            return value

        return core_schema.no_info_after_validator_function(validate, handler(source))

    @cached_property
    def buckets(self) -> dict[str, str]:
        """The buckets the paths return resources in, each with its response schema's import path."""

        buckets = {}
        for config in self.paths.values():
            response_schema = config["response_schema"]
            buckets[config["bucket"]] = (
                response_schema
                if isinstance(response_schema, str)
                else f"{response_schema.__module__}.{response_schema.__qualname__}"
            )

        return buckets

    @staticmethod
    def bucket_schema(bucket: str) -> Optional[type[BaseModel]]:
        """The response schema of a bucket's resources, from any include parameter that returns the bucket."""

        import_path = next((paths.buckets[bucket] for paths in IncludePaths.registry if bucket in paths.buckets), None)

        return import_string(import_path) if import_path else None

    def __get_pydantic_json_schema__(self, schema: core_schema.CoreSchema, handler: GetJsonSchemaHandler) -> dict:
        return {**comma_array_schema(Literal[*self.paths]), INCLUDE_BUCKETS_KEY: self.buckets}


def sortby_array_schema(literal_type: Any) -> dict:
    """
    Generates the JSON schema for a comma-separated sortby parameter. The enum lists each field
    in the given Literal type, which holds 'field' and '-field', plus '+field' for ascending.
    """

    schema = comma_array_schema(literal_type)
    fields = schema["items"]["enum"]
    schema["items"]["enum"] = [
        *fields,
        *[f"+{field}" for field in fields if not field.startswith("-")],
    ]

    return schema


TextSearchQuery = Annotated[
    Optional[list[str]],
    WithJsonSchema({
        "type": "array",
        "items": {"type": "string"},
        "minItems": 1,
        "style": "form",
        "explode": False,
    }),
]


def text_search_query(searchable: bool = True):
    if not searchable:
        return Query(
            None,
            description="Full-text search. This collection has no searchable text, so any "
            "search term matches nothing.",
        )

    return Query(
        None,
        description="Full-text search. Comma-separated terms are combined with OR. The "
        "whitespace-separated words of a term match as a phrase: together and in the order "
        "given. Matching is case-insensitive, and each word matches the start of a word.",
    )


QueryBool = Annotated[
    bool,
    BeforeValidator(parse_query_bool),
    WithJsonSchema({"type": "boolean"}),
]

LimitQuery = Annotated[
    Optional[int],
    AfterValidator(clamp_limit),
    WithJsonSchema({"type": "integer", "minimum": 0, "maximum": MAX_LIMIT}),
]


def properties_query():
    return Query(
        None,
        description="Comma-separated list of properties to include in the response. "
        "All properties are returned if omitted.",
    )


def offset_query():
    return Query(0, ge=0, description="Number of items to skip.")


def limit_query():
    return Query(
        100,
        ge=0,
        description=f"The maximum number of items to return. (default: 100, maximum: {MAX_LIMIT})",
    )


class BaseQueryParameters(Schema):
    model_config = ConfigDict(
        populate_by_name=True,
        str_strip_whitespace=True,
        alias_generator=to_camel,
        field_title_generator=human_title,
    )

    @field_validator("*", mode="after")
    @classmethod
    def convert_null_values(cls, value: Any, info: ValidationInfo) -> Any:
        """
        Converts 'null' to None for parameters whose type declares Literal["null"], where it
        selects items whose value is null. Matching is case-sensitive, and parameters that
        don't declare it treat 'null' as an ordinary value.
        """

        if not accepts_null(cls.model_fields[info.field_name].annotation):
            return value

        if value == NULL_QUERY_VALUE:
            return None
        if isinstance(value, list):
            return [None if v == NULL_QUERY_VALUE else v for v in value]

        return value


class CollectionQueryParameters(BaseQueryParameters):
    properties: Optional[str] = properties_query()
    include: Optional[str] = Query(
        None,
        description="Comma-separated list of related resources to include in the response.",
    )
    offset: Optional[int] = offset_query()
    limit: LimitQuery = limit_query()


class PaginatedQueryParameters(BaseQueryParameters):
    """CollectionQueryParameters without include, for collections whose items have no related resources."""

    properties: Optional[str] = properties_query()
    offset: Optional[int] = offset_query()
    limit: LimitQuery = limit_query()


class BasePostBody(Schema):
    @field_validator("*", mode="before")
    def empty_str_to_none(cls, value):
        if isinstance(value, str) and value == "":
            return None
        return value

    model_config = ConfigDict(
        populate_by_name=True,
        str_strip_whitespace=True,
        alias_generator=to_camel,
        field_title_generator=human_title,
    )


class PartialMetaclass(type(Schema)):
    """
    Metaclass for creating "partial" schemas.

    Marks all fields as `Unset` by default, necessary for PATCH operations where only provided fields should
    be included, or responses where a subset of fields is selected by the client. Copies all inherited model fields and
    annotations to avoid mutating base classes.
    """

    def __new__(
        cls, name: str, bases: tuple[type, ...], attrs: dict, **kwargs
    ) -> "PartialMetaclass":
        new_cls = super().__new__(cls, name, bases, attrs, **kwargs)
        fields = {k: copy.deepcopy(v) for k, v in new_cls.model_fields.items()}

        for field in fields.values():
            field.default = Unset

            metadata = field.metadata
            original_annotation = field.annotation

            if metadata:
                constrained_arm = Annotated[original_annotation, *metadata]
                field.metadata = []
            else:
                constrained_arm = original_annotation

            field.annotation = Union[constrained_arm, type(Unset)]

        # `model_fields` is a read-only view of `__pydantic_fields__` as of newer
        # pydantic versions, so the canonical field mapping must be updated directly
        # for schema regeneration to pick up the mutated defaults/annotations.
        new_cls.__pydantic_fields__ = fields
        new_cls.model_rebuild(force=True)  # noqa

        return new_cls


class BasePatchBody(Schema, metaclass=PartialMetaclass):
    @field_validator("*", mode="before")
    def empty_str_to_none(cls, value):
        if isinstance(value, str) and value == "":
            return None
        return value

    model_config = ConfigDict(
        populate_by_name=True,
        str_strip_whitespace=True,
        alias_generator=to_camel,
        field_title_generator=human_title,
    )


def parse_requested_properties(info: SerializationInfo) -> Optional[set[str]]:
    """
    Parses and retrieves the requested properties from the serialization context.

    Extracts the "properties" parameter from the serialization context's request and
    converts it into a set of property names. If no properties are specified in the
    request, the function returns None.
    """

    request = (info.context or {}).get("request") if info.context else None
    query_dict = getattr(request, "GET", None) if request is not None else None
    raw_values = query_dict.getlist("properties") if query_dict is not None else []
    parsed = split_comma_separated(raw_values)

    if not parsed:
        return None

    return set(parsed) | response_required_fields(request)


def filter_requested_properties(item: Any, requested: set[str]) -> Any:
    """
    Filters properties of a dictionary based on a specified set of keys.

    This function takes a dictionary and a set of requested keys and returns a new dictionary
    containing only the key-value pairs where the key exists in the requested set. If the input
    item is not a dictionary, it is returned as is.
    """

    if not isinstance(item, dict):
        return item

    return {k: v for k, v in item.items() if k in requested}


def page_links(info: SerializationInfo, meta: "PaginationMeta", returned: int) -> Optional[list[dict]]:
    """Serialized self, next and prev links for a page of results, or None without a request."""

    request = get_request(info)
    if request is None:
        return None

    return [
        link.model_dump(exclude_none=True)
        for link in build_page_links(request, meta.offset, meta.limit, returned)
    ]


class ItemId(Schema):
    """Identifies an item by UUID."""

    id: uuid.UUID = Field(..., description="The item's unique identifier.")


class NewItemId(Schema):
    """Lets a client supply a new item's UUID."""

    id: Optional[uuid.UUID] = Field(None, description="The new item's identifier. Generated if omitted.")


class AttributeGetter(DjangoGetter):
    """
    django-ninja's DjangoGetter without its fallback to Django's template Variable.resolve for an attribute the
    object doesn't have. Response schemas try a field's camelCase alias before its name, so for a model instance the
    alias misses on every field of every item, and the fallback calls dir() on each miss. Without dots in the key, the
    fallback can only find a value by indexing, so it's kept for objects that support indexing, as are dicts and
    resolvers.
    """

    __slots__ = ()

    def __getattr__(self, key: str) -> Any:
        obj = self._obj
        if key in self._schema_cls._ninja_resolvers or isinstance(obj, dict) or hasattr(type(obj), "__getitem__"):
            return super().__getattr__(key)

        return self._convert_result(getattr(obj, key))


class BaseGetResponse(Schema):
    model_config = ConfigDict(
        populate_by_name=True,
        str_strip_whitespace=True,
        alias_generator=to_camel,
        field_title_generator=human_title,
    )

    @model_validator(mode="wrap")
    @classmethod
    def _run_root_validator(cls, values: Any, handler: ModelWrapValidatorHandler, info: ValidationInfo) -> Any:
        """
        Overrides django-ninja's root validator. A value that is already an instance of the schema, such as a service
        that returns XResponse.model_validate(obj), is returned as it is: wrapped in a getter, pydantic wouldn't
        recognise it and would validate it in full again. Other values are read through AttributeGetter.
        """

        if isinstance(values, cls):
            return values

        if cls.model_config.get("extra") == "forbid" or cls.model_config.get("validate_assignment", False):
            handler(values)

        return handler(AttributeGetter(values, cls, info.context))


class CreatedResponse(ItemId):
    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)


def _require_number_returned(schema: dict) -> None:
    schema["required"] = [*schema.get("required", []), "numberReturned"]
    schema["properties"]["numberReturned"].pop("default", None)


class PaginationMeta(Schema):
    limit: int
    offset: int
    number_matched: int = Field(
        ...,
        description="The number of items that match the request's selection parameters."
    )
    number_returned: int = Field(
        default=0,
        description="The number of items in the response.",
    )

    model_config = ConfigDict(
        populate_by_name=True, alias_generator=to_camel, json_schema_extra=_require_number_returned
    )


class ItemResponse(Schema, Generic[T]):
    included: Optional[dict[str, list[Any]]] = None
    data: T
    links: list[Link] = []

    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)

    @model_serializer(mode="wrap")
    def _finalize(self, handler, info: SerializationInfo):
        data = handler(self)
        if not isinstance(data, dict):
            return data

        requested = parse_requested_properties(info)
        if requested is not None:
            data["data"] = filter_requested_properties(data.get("data"), requested)

        if self.links:
            data["links"] = [link.model_dump(exclude_none=True) for link in self.links]
            return data

        request = get_request(info)
        if request is not None:
            links = [
                build_self_link(request),
                *build_alternate_links(request),
                build_profile_link(request),
                build_describedby_link(request),
                build_collection_link(request),
            ]
            data["links"] = [link.model_dump(exclude_none=True) for link in links if link is not None]

        return data


class PaginatedResponse(Schema, Generic[T]):
    """
    A page of items. Item schemas whose entries aren't one per item, such as observation groups, set returned to the
    number of items on the page, which paging follows, and define filter_properties(item, requested) to apply the
    properties parameter to an entry.
    """

    included: Optional[dict[str, list[Any]]] = None
    data: list[T]
    meta: PaginationMeta
    links: list[Link] = []
    returned: Optional[int] = Field(None, exclude=True)

    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)

    @model_validator(mode="after")
    def _set_number_returned(self):
        self.meta.number_returned = self.returned if self.returned is not None else len(self.data)
        return self

    @model_serializer(mode="wrap")
    def _finalize(self, handler, info: SerializationInfo):
        data = handler(self)
        if not isinstance(data, dict):
            return data

        if not data.get("included"):
            data.pop("included", None)

        requested = parse_requested_properties(info)
        if requested is not None and isinstance(data.get("data"), list):
            filter_item = getattr(self.item_schema(), "filter_properties", filter_requested_properties)
            data["data"] = [filter_item(item, requested) for item in data["data"]]

        links = page_links(info, self.meta, self.returned if self.returned is not None else len(self.data))
        if links is not None:
            data["links"] = links

        return data

    @classmethod
    def item_schema(cls) -> Optional[type]:
        args = cls.__pydantic_generic_metadata__.get("args") or ()
        return args[0] if args else None
