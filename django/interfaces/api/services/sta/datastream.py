import uuid

from collections import defaultdict
from typing import Optional, Literal, Sequence, get_args
from django.contrib.auth import get_user_model
from django.contrib.postgres.search import SearchVector
from django.db import IntegrityError, transaction
from django.db.models import Min, Max, Count, Exists, OuterRef
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.http import StreamingHttpResponse

from core.iam.models import ServiceAccount
from core.iam.permissions.anonymous import AnonymousPrincipal
from core.sta.models import (
    Datastream,
    MonitoringSite,
    Observation,
    DatastreamLinkedResource,
)
from core.sta.models.datastream import PROFILE_COVERAGE
from interfaces.api.http.errors import BadRequestError, ConflictError, NotFoundError, PermissionDeniedError
from interfaces.api.service import APIService
from interfaces.api.schemas import (
    BoundingBox,
    TimeInterval,
    DatastreamPostBody,
    DatastreamPatchBody,
    LinkedResourcePostBody,
)
from interfaces.api.schemas.sta.datastream import (
    DatastreamSortByFields,
    DatastreamResponse,
    DATASTREAM_INCLUDE_RELATIONS,
)

from .monitoring_site import MonitoringSiteAPIService

User = get_user_model()

monitoring_site_service = MonitoringSiteAPIService()

ObservationStatisticsField = Literal[
    "phenomenon_begin_time",
    "phenomenon_end_time",
    "result_begin_time",
    "result_end_time",
    "value_count",
    "z_min",
    "z_max",
]

OBSERVATION_STATISTICS_FIELDS: tuple[ObservationStatisticsField, ...] = (
    "phenomenon_begin_time",
    "phenomenon_end_time",
    "value_count",
    "z_min",
    "z_max",
)


class DatastreamAPIService(APIService):
    INCLUDE_RELATIONS = DATASTREAM_INCLUDE_RELATIONS

    def get_datastream_for_action(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        action: Literal["view", "edit", "delete"],
        select_related: Optional[list[str]] = None,
        prefetch_related: Optional[list[str]] = None,
    ):
        queryset = Datastream.objects.filter(pk=uid).select_related(
            "monitoring_site"
        ).prefetch_related("datastream_linked_resources")
        if select_related:
            queryset = queryset.select_related(*select_related)
        if prefetch_related:
            queryset = queryset.prefetch_related(*prefetch_related)

        queryset = principal.annotate_permissions(queryset)

        try:
            datastream = queryset.get()
        except Datastream.DoesNotExist:
            raise NotFoundError("Datastream does not exist")

        if not principal.can_view(datastream):
            raise NotFoundError("Datastream does not exist")

        if action != "view" and not getattr(principal, f"can_{action}")(datastream):
            raise PermissionDeniedError(
                f"You do not have permission to {action} this datastream",
            )

        return datastream

    @classmethod
    def _include_query_hints(
        cls, requested_includes: set[str]
    ) -> tuple[list[str], list[str]]:
        select_paths = cls.resolve_select_related_paths(
            requested_includes, cls.INCLUDE_RELATIONS
        )
        prefetch_paths = []

        if "workspace" in requested_includes:
            select_paths.append("monitoring_site__workspace__owner")
        if "monitoringSite" in requested_includes:
            prefetch_paths.append("monitoring_site__monitoring_site_linked_resources")

        return select_paths, prefetch_paths

    @staticmethod
    def apply_tag_filter(queryset, tags: list[str]):
        if not tags:
            return queryset

        for tag in tags:
            if ":" not in tag:
                raise BadRequestError(f"Invalid tag format: '{tag}'. Must be 'key:value'.")

            key, value = tag.split(":", 1)
            queryset = queryset.filter(tags__contains={key: value})

        return queryset

    @classmethod
    def apply_site_bbox(
        cls,
        principal: User | ServiceAccount | AnonymousPrincipal,
        queryset,
        bbox: Optional[BoundingBox],
    ):
        """
        Filters datastreams to those whose monitoring site lies inside a bounding box, which is their GeoJSON
        geometry (interfaces/api/geometry.py). Datastreams, whose site the principal can't view, have no geometry,
        so they match any box, and the site's location never affects the result.
        """

        if bbox is None:
            return queryset

        visible_site = principal.filter_by_permission(
            MonitoringSite.objects.filter(pk=OuterRef("monitoring_site_id")), "can_view"
        )

        return queryset.filter(
            Exists(visible_site.filter(cls.bbox_q(bbox))) | ~Exists(visible_site)
        )

    def list(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        offset: Optional[int] = None,
        limit: Optional[int] = None,
        sortby: Optional[list[str]] = None,
        filtering: Optional[dict] = None,
        include: Optional[list[str]] = None,
        bbox: Optional[BoundingBox] = None,
        datetime_interval: Optional[TimeInterval] = None,
    ):
        requested_includes = self.resolve_include_set(include)
        queryset = Datastream.objects

        for field in [
            "monitoring_site__workspace_id",
            "monitoring_site_id",
            "method_id",
            "observed_property_id",
            "processing_level_id",
            "unit_id",
            "z_unit_id",
            "observations__result_qualifier_id",
            "type",
            "z_reference",
            "sampled_medium",
            "status",
            "is_private",
            "value_count__lte",
            "value_count__gte",
        ]:
            if field in filtering:
                if field == "is_private":
                    queryset = self.apply_filters(
                        queryset, f"is_private", filtering[field]
                    )
                    queryset = self.apply_filters(
                        queryset, f"monitoring_site__is_private", filtering[field]
                    )
                    queryset = self.apply_filters(
                        queryset, f"monitoring_site__workspace__is_private", filtering[field]
                    )
                elif field == "observations__result_qualifier_id":
                    queryset = Datastream.objects.none()
                else:
                    queryset = self.apply_filters(queryset, field, filtering[field])

        queryset = self.apply_site_bbox(principal, queryset, bbox)
        queryset = self.apply_datetime_interval(
            queryset, datetime_interval, "phenomenon_begin_time", "phenomenon_end_time"
        )
        queryset = self.apply_tag_filter(queryset, filtering.get("tag"))
        search = filtering.get("q")
        metadata_vectors = {}
        if search and search.strip() and filtering.get("monitoring_site_id"):
            # Site lists also search the current names of their linked metadata.
            # Keep catalog-wide searches on the indexed datastream vector.
            metadata_vectors = {
                f"{relation}_name_search": SearchVector(f"{relation}__name", config="simple")
                for relation in ("method", "observed_property", "processing_level", "unit")
            }
            queryset = queryset.alias(**metadata_vectors)
        queryset, has_search = self.apply_search(
            queryset, search, additional_fields=tuple(metadata_vectors)
        )
        if any(field.lstrip("-") == "valueCount" for field in (sortby or [])):
            # Streams without observation statistics display as zero observations.
            queryset = queryset.annotate(observation_sort_count=Coalesce("value_count", 0))
        queryset = self.apply_sorting(
            queryset,
            sortby,
            list(get_args(DatastreamSortByFields)),
            field_aliases={"valueCount": "observation_sort_count"},
            rank=has_search,
        )

        queryset = queryset.select_related("monitoring_site").prefetch_related(
            "datastream_linked_resources"
        )

        if requested_includes:
            select_paths, prefetch_paths = self._include_query_hints(requested_includes)
            queryset = queryset.select_related(*select_paths)
            if prefetch_paths:
                queryset = queryset.prefetch_related(*prefetch_paths)

        queryset = principal.filter_by_permission(queryset, "can_view").distinct()
        queryset, meta = self.apply_pagination(queryset, offset, limit)
        datastreams = list(queryset.all())

        return {
            "data": [DatastreamResponse.model_validate(ds) for ds in datastreams],
            "meta": meta,
            "included": self.resolve_includes(
                datastreams, requested_includes, self.INCLUDE_RELATIONS
            ),
        }

    def list_visualization_bootstrap(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        filtering: Optional[dict] = None,
    ) -> dict[str, Sequence[dict]]:
        filtering = filtering or {}
        queryset = principal.filter_by_permission(Datastream.objects, "can_view")

        if "monitoring_site__workspace_id" in filtering:
            queryset = self.apply_filters(
                queryset,
                "monitoring_site__workspace_id",
                filtering["monitoring_site__workspace_id"],
            )

        datastream_rows = list(
            queryset.select_related(
                "monitoring_site",
                "method",
                "observed_property",
                "processing_level",
                "unit",
                "z_unit",
            )
            .order_by("id")
            .values(
                "id",
                "name",
                "monitoring_site_id",
                "monitoring_site__workspace_id",
                "monitoring_site__name",
                "monitoring_site__code",
                "method_id",
                "method__name",
                "observed_property_id",
                "observed_property__name",
                "observed_property__code",
                "processing_level_id",
                "processing_level__name",
                "unit_id",
                "unit__name",
                "unit__symbol",
                "type",
                "z_reference",
                "z_unit_id",
                "z_unit__symbol",
                "no_data_value",
                "aggregation_statistic",
                "time_aggregation_interval",
                "time_aggregation_interval_unit",
                "value_count",
                "phenomenon_begin_time",
                "phenomenon_end_time",
                "intended_time_spacing",
                "intended_time_spacing_unit",
            )
            .distinct()
        )

        monitoring_sites_by_id: dict[str, dict] = {}
        observed_properties_by_id: dict[str, dict] = {}
        processing_levels_by_id: dict[str, dict] = {}
        datastreams: list[dict] = []

        for row in datastream_rows:
            monitoring_site_id = str(row["monitoring_site_id"])
            observed_property_id = str(row["observed_property_id"])
            processing_level_id = str(row["processing_level_id"])

            monitoring_sites_by_id.setdefault(
                monitoring_site_id,
                {
                    "id": monitoring_site_id,
                    "workspace_id": str(row["monitoring_site__workspace_id"]),
                    "name": row["monitoring_site__name"],
                    "code": row["monitoring_site__code"],
                },
            )
            observed_properties_by_id.setdefault(
                observed_property_id,
                {
                    "id": observed_property_id,
                    "name": row["observed_property__name"],
                    "code": row["observed_property__code"],
                },
            )
            processing_levels_by_id.setdefault(
                processing_level_id,
                {
                    "id": processing_level_id,
                    "name": row["processing_level__name"],
                },
            )
            datastreams.append(
                {
                    "id": str(row["id"]),
                    "name": row["name"],
                    "monitoring_site_id": monitoring_site_id,
                    "method_id": str(row["method_id"]),
                    "method_name": row["method__name"],
                    "observed_property_id": observed_property_id,
                    "processing_level_id": processing_level_id,
                    "unit_id": str(row["unit_id"]),
                    "unit_name": row["unit__name"],
                    "unit_symbol": row["unit__symbol"],
                    "type": row["type"],
                    "z_reference": row["z_reference"],
                    "z_unit_id": str(row["z_unit_id"]) if row["z_unit_id"] else None,
                    "z_unit_symbol": row["z_unit__symbol"],
                    "no_data_value": row["no_data_value"],
                    "aggregation_statistic": row["aggregation_statistic"],
                    "time_aggregation_interval": row["time_aggregation_interval"],
                    "time_aggregation_interval_unit": row[
                        "time_aggregation_interval_unit"
                    ],
                    "value_count": row["value_count"],
                    "phenomenon_begin_time": row["phenomenon_begin_time"],
                    "phenomenon_end_time": row["phenomenon_end_time"],
                    "intended_time_spacing": row["intended_time_spacing"],
                    "intended_time_spacing_unit": row["intended_time_spacing_unit"],
                }
            )

        return {
            "monitoring_sites": list(monitoring_sites_by_id.values()),
            "datastreams": datastreams,
            "observed_properties": list(observed_properties_by_id.values()),
            "processing_levels": list(processing_levels_by_id.values()),
        }

    def get(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        include: Optional[list[str]] = None,
    ):
        requested_includes = self.resolve_include_set(include)
        select_paths, prefetch_paths = self._include_query_hints(requested_includes)

        datastream = self.get_datastream_for_action(
            principal=principal,
            uid=uid,
            action="view",
            select_related=select_paths,
            prefetch_related=prefetch_paths,
        )

        return {
            "data": DatastreamResponse.model_validate(datastream),
            "included": self.resolve_includes(
                [datastream], requested_includes, self.INCLUDE_RELATIONS
            ),
        }

    def create(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        data: DatastreamPostBody,
    ):
        monitoring_site = self.handle_http_404_error(
            monitoring_site_service.get_monitoring_site_for_action,
            principal=principal,
            uid=data.monitoring_site_id,
            action="view",
        )
        workspace, _ = self.get_workspace(
            principal=principal, workspace_id=monitoring_site.workspace_id
        )

        if not principal.can_create("Datastream", workspace=workspace):
            raise PermissionDeniedError("You do not have permission to create this datastream")

        datastream = Datastream(
            pk=data.id,
            **data.dict(include=set(DatastreamPostBody.model_fields.keys())),
        )
        datastream.full_clean()

        try:
            datastream.save()
        except IntegrityError:
            raise ConflictError("The operation could not be completed due to a resource conflict.")

        return {"id": datastream.id}

    @transaction.atomic
    def update(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        data: DatastreamPatchBody,
    ):
        datastream = self.get_datastream_for_action(
            principal=principal, uid=uid, action="edit"
        )
        datastream_data = data.dict(
            include=set(DatastreamPatchBody.model_fields.keys()), exclude_unset=True
        )

        if data.monitoring_site_id:
            self.handle_http_404_error(
                monitoring_site_service.get_monitoring_site_for_action,
                principal=principal,
                uid=data.monitoring_site_id,
                action="view",
            )

        # Scalar-only edits must not save stale tags over another update.
        datastream = Datastream.objects.select_for_update().get(pk=datastream.pk)

        self.apply_merge_patch(datastream, datastream_data)

        datastream.full_clean()
        datastream.save()

    def delete(self, principal: User | ServiceAccount | AnonymousPrincipal, uid: uuid.UUID):
        datastream = self.get_datastream_for_action(
            principal=principal, uid=uid, action="delete"
        )
        datastream.delete()

        return "Datastream deleted"

    @staticmethod
    def get_tag_keys(
        principal: User | ServiceAccount | AnonymousPrincipal,
        workspace_id: Optional[uuid.UUID],
        datastream_id: Optional[uuid.UUID],
    ):
        queryset = principal.filter_by_permission(Datastream.objects, "can_view")

        if workspace_id:
            queryset = queryset.filter(monitoring_site__workspace_id=workspace_id)

        if datastream_id:
            queryset = queryset.filter(id=datastream_id)

        tag_keys: dict[str, set[str]] = defaultdict(set)
        for tags in queryset.values_list("tags", flat=True):
            if not isinstance(tags, dict):
                continue
            for key, value in tags.items():
                if isinstance(key, str) and isinstance(value, str):
                    tag_keys[key].add(value)

        return {key: sorted(values) for key, values in tag_keys.items()}

    def get_linked_resources(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        offset: Optional[int] = None,
        limit: Optional[int] = None,
        filtering: Optional[dict] = None,
    ):
        datastream = self.get_datastream_for_action(
            principal=principal, uid=uid, action="view"
        )

        queryset = datastream.datastream_linked_resources

        if filtering.get("type"):
            queryset = self.apply_filters(queryset, "type", filtering["type"])

        queryset = self.apply_sorting(queryset, [], [], default_sortby=("name",))
        queryset, meta = self.apply_pagination(queryset, offset, limit)

        return {"data": list(queryset), "meta": meta}

    def get_linked_resource(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        linked_resource_id: uuid.UUID,
    ):
        datastream = self.get_datastream_for_action(
            principal=principal, uid=uid, action="view"
        )

        return self.get_linked_resource_by_id(
            linked_resource_model=DatastreamLinkedResource,
            parent_field="datastream",
            parent=datastream,
            linked_resource_id=linked_resource_id,
        )

    def add_linked_resource(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        file,
        link: Optional[str],
        data: LinkedResourcePostBody,
    ):
        datastream = self.get_datastream_for_action(
            principal=principal, uid=uid, action="edit"
        )

        return self.create_linked_resource(
            linked_resource_model=DatastreamLinkedResource,
            parent_field="datastream",
            parent=datastream,
            file=file,
            link=link,
            data=data,
        )

    def update_linked_resource(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        linked_resource_id: uuid.UUID,
        name: Optional[str],
        description: Optional[str],
        type: Optional[str],
        file,
        link: Optional[str],
    ):
        datastream = self.get_datastream_for_action(principal=principal, uid=uid, action="edit")

        return self.update_linked_resource_fields(
            linked_resource_model=DatastreamLinkedResource,
            parent_field="datastream",
            parent=datastream,
            linked_resource_id=linked_resource_id,
            name=name,
            description=description,
            type=type,
            file=file,
            link=link,
        )

    def remove_linked_resource(
        self, principal: User | ServiceAccount | AnonymousPrincipal, uid: uuid.UUID, linked_resource_id: uuid.UUID
    ):
        datastream = self.get_datastream_for_action(principal=principal, uid=uid, action="edit")

        self.delete_linked_resource(
            linked_resource_model=DatastreamLinkedResource,
            parent_field="datastream",
            parent=datastream,
            linked_resource_id=linked_resource_id,
        )

    @staticmethod
    def generate_csv(datastream: Datastream, observations=None):
        if observations is None:
            observations = Observation.objects.filter(datastream=datastream).order_by(
                "phenomenon_time", "z"
            )

        is_profile = datastream.type == PROFILE_COVERAGE
        z_information = (
            f"# ZReference: {datastream.z_reference}\n"
            f"# ZUnit: {datastream.z_unit.name} ({datastream.z_unit.symbol})\n"
            if is_profile else ""
        )

        latitude = (
            round(datastream.monitoring_site.latitude, 6)
            if datastream.monitoring_site.latitude
            else "None"
        )
        longitude = (
            round(datastream.monitoring_site.longitude, 6)
            if datastream.monitoring_site.longitude
            else "None"
        )
        elevation_m = (
            round(datastream.monitoring_site.elevation_m, 6)
            if datastream.monitoring_site.elevation_m
            else "None"
        )

        yield (
            f"# =============================================================================\n"
            f"# Generated on: {timezone.now().isoformat()}\n"
            f"# \n"
            f"# Workspace:\n"
            f"# -------------------------------------\n"
            f"# Name: {datastream.monitoring_site.workspace.name}\n"
            f"# Owner: {datastream.monitoring_site.workspace.owner.name}\n"
            f"# Contact Email: {datastream.monitoring_site.workspace.owner.email}\n"
            f"#\n"
            f"# Site Information:\n"
            f"# -------------------------------------\n"
            f"# Name: {datastream.monitoring_site.name}\n"
            f"# Description: {datastream.monitoring_site.description}\n"
            f"# Code: {datastream.monitoring_site.code}\n"
            f"# Type: {datastream.monitoring_site.type}\n"
            f"#\n"
            f"# Location Information:\n"
            f"# -------------------------------------\n"
            f"# Latitude: {latitude}\n"
            f"# Longitude: {longitude}\n"
            f"# Elevation_m: {elevation_m}\n"
            f"# ElevationDatum: {datastream.monitoring_site.elevation_datum}\n"
            f"# State: {datastream.monitoring_site.admin_area_1}\n"
            f"# County: {datastream.monitoring_site.admin_area_2}\n"
            f"#\n"
            f"# Datastream Information:\n"
            f"# -------------------------------------\n"
            f"# Name: {datastream.name}\n"
            f"# Description: {datastream.description}\n"
            f"# Type: {datastream.type}\n"
            f"# Status: {datastream.status}\n"
            f"# SampledMedium: {datastream.sampled_medium}\n"
            f"# ValueCount: {datastream.value_count}\n"
            f"# NoDataValue: {datastream.no_data_value}\n"
            f"# IntendedTimeSpacing: {datastream.intended_time_spacing}\n"
            f"# IntendedTimeSpacingUnit: {datastream.intended_time_spacing_unit}\n"
            f"# AggregationStatistic: {datastream.aggregation_statistic}\n"
            f"# TimeAggregationInterval: {datastream.time_aggregation_interval}\n"
            f"# TimeAggregationIntervalUnit: {datastream.time_aggregation_interval_unit}\n"
            f"{z_information}"
            f"#\n"
            f"# Method Information:\n"
            f"# -------------------------------------\n"
            f"# Name: {datastream.method.name}\n"
            f"# Description: {datastream.method.description}\n"
            f"# Code: {datastream.method.code}\n"
            f"# Type: {datastream.method.type}\n"
            f"# Definition: {datastream.method.definition}\n"
            f"# SensorModelManufacturer: {datastream.method.sensor_model_manufacturer}\n"
            f"# SensorModel: {datastream.method.sensor_model}\n"
            f"# SensorModelDefinition: {datastream.method.sensor_model_definition}\n"
            f"#\n"
            f"# Observed Property Information:\n"
            f"# -------------------------------------\n"
            f"# Name: {datastream.observed_property.name}\n"
            f"# Definition: {datastream.observed_property.definition}\n"
            f"# Description: {datastream.observed_property.description}\n"
            f"# Type: {datastream.observed_property.type}\n"
            f"# Code: {datastream.observed_property.code}\n"
            f"#\n"
            f"# Unit Information:\n"
            f"# -------------------------------------\n"
            f"# Name: {datastream.unit.name}\n"
            f"# Symbol: {datastream.unit.symbol}\n"
            f"# Definition: {datastream.unit.definition}\n"
            f"# Type: {datastream.unit.type}\n"
            f"#\n"
            f"# Processing Level Information:\n"
            f"# -------------------------------------\n"
            f"# Code: {datastream.processing_level.code}\n"
            f"# Name: {datastream.processing_level.name}\n"
            f"# Description: {datastream.processing_level.description}\n"
            f"# Definition: {datastream.processing_level.definition}\n"
            f"#\n"
            f"# Data Disclaimer:\n"
            f"# -------------------------------------\n"
            f"# Output date/time values are in UTC unless they were input to HydroServer without time zone offset information. In that case, date/time values are output as they were supplied to HydroServer.\n"
            f"# {datastream.monitoring_site.data_disclaimer if datastream.monitoring_site.data_disclaimer else ''}\n"
            f"# =============================================================================\n"
        )

        if is_profile:
            yield "ResultTime,Z,Result,ResultQualifiers\n"
        else:
            yield "ResultTime,Result,ResultQualifiers\n"

        for phenomenon_time, z, result, quality_code in observations.values_list(
            "phenomenon_time", "z", "result", "quality_code"
        ):
            z_column = f"{float(z)}," if is_profile else ""
            quality_column = f'"{quality_code}"' if quality_code else ""
            yield f"{phenomenon_time.isoformat()},{z_column}{result},{quality_column}\n"

    def get_csv(self, principal: User | ServiceAccount | AnonymousPrincipal, uid: uuid.UUID):
        datastream = self.get_datastream_for_action(
            principal=principal, uid=uid, action="view"
        )
        visible_observations = principal.filter_by_permission(
            Observation.objects, "can_view"
        ).filter(
            datastream=datastream
        ).order_by("phenomenon_time", "z")

        response = StreamingHttpResponse(
            self.generate_csv(datastream, observations=visible_observations),
            content_type="text/csv",
        )
        response["Content-Disposition"] = (
            f'attachment; filename="{datastream.name}.csv"'
        )

        return response

    @staticmethod
    def update_observation_statistics(
        datastream: Datastream,
        fields: Sequence[ObservationStatisticsField],
    ) -> None:
        aggregations = {}

        if "phenomenon_begin_time" in fields:
            aggregations["phenomenon_begin_time"] = Min("phenomenon_time")
        if "phenomenon_end_time" in fields:
            aggregations["phenomenon_end_time"] = Max("phenomenon_time")
        if "result_begin_time" in fields:
            aggregations["result_begin_time"] = Min("result_time")
        if "result_end_time" in fields:
            aggregations["result_end_time"] = Max("result_time")
        if "value_count" in fields:
            aggregations["value_count"] = Count("id")
        if "z_min" in fields:
            aggregations["z_min"] = Min("z")
        if "z_max" in fields:
            aggregations["z_max"] = Max("z")

        if not aggregations:
            return

        aggregate = Observation.objects.filter(datastream=datastream).aggregate(
            **aggregations
        )

        if "phenomenon_begin_time" in fields:
            datastream.phenomenon_begin_time = aggregate.get("phenomenon_begin_time")
        if "phenomenon_end_time" in fields:
            datastream.phenomenon_end_time = aggregate.get("phenomenon_end_time")
        if "result_begin_time" in fields:
            datastream.result_begin_time = aggregate.get("result_begin_time")
        if "result_end_time" in fields:
            datastream.result_end_time = aggregate.get("result_end_time")
        if "value_count" in fields:
            datastream.value_count = aggregate.get("value_count")
        if "z_min" in fields:
            datastream.z_min = aggregate.get("z_min")
        if "z_max" in fields:
            datastream.z_max = aggregate.get("z_max")

        datastream.save(update_fields=list(aggregations))
