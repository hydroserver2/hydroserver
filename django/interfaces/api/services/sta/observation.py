import uuid
import hashlib

from typing import Optional, Literal, get_args
from datetime import datetime
from psycopg.errors import UniqueViolation
from django.http import HttpResponse
from django.contrib.auth import get_user_model
from django.db.models import Q, Count, Max, Func, F, Sum
from django.db.utils import IntegrityError

from core.iam.models import ServiceAccount
from core.iam.permissions.anonymous import AnonymousPrincipal
from core.sta.models import (
    Datastream, Observation, ResultQualifier, normalize_z_values, normalize_result,
)
from interfaces.api.service import APIService
from interfaces.api.services.sta.datastream import DatastreamAPIService, OBSERVATION_STATISTICS_FIELDS
from interfaces.api.http.errors import BadRequestError, ConflictError, PermissionDeniedError, NotFoundError
from interfaces.api.schemas import BoundingBox, PaginatedResponse, TimeInterval
from interfaces.api.schemas.sta.observation import (
    ObservationFields,
    ObservationSortByFields,
    ObservationResponse,
    ObservationPostBody,
    ObservationBulkPostBody,
    ObservationBulkColumnarPostBody,
    ObservationBulkDeleteBody,
    ObservationColumnResponse,
    ObservationColumns,
    ObservationRowResponse,
    OBSERVATION_GROUP_FIELDS,
    OBSERVATION_GROUP_WORKSPACE_FIELD,
    OBSERVATION_INCLUDE_RELATIONS,
)

User = get_user_model()
datastream_service = DatastreamAPIService()

DATASTREAM_FILTERS = {
    "workspace_id": "datastream__monitoring_site__workspace_id",
    "monitoring_site_id": "datastream__monitoring_site_id",
    "observed_property_id": "datastream__observed_property_id",
    "processing_level_id": "datastream__processing_level_id",
    "method_id": "datastream__method_id",
    "unit_id": "datastream__unit_id",
    "type": "datastream__type",
    "datastream_status": "datastream__status",
    "datastream_sampled_medium": "datastream__sampled_medium",
    "datastream_aggregation_statistic": "datastream__aggregation_statistic",
    "datastream_z_reference": "datastream__z_reference",
    "monitoring_site_type": "datastream__monitoring_site__type",
    "monitoring_site_country": "datastream__monitoring_site__country",
    "monitoring_site_admin_area_1": "datastream__monitoring_site__admin_area_1",
    "monitoring_site_admin_area_2": "datastream__monitoring_site__admin_area_2",
}
DATASTREAM_TAG_FILTERS = {
    "datastream_tag": "datastream__tags",
    "monitoring_site_tag": "datastream__monitoring_site__tags",
}


class ObservationAPIService(APIService):
    INCLUDE_RELATIONS = OBSERVATION_INCLUDE_RELATIONS

    def get_observation_for_action(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        action: Literal["view", "edit", "delete"],
        datastream_id: Optional[uuid.UUID] = None,
        select_related: Optional[list[str]] = None,
        latest: bool = False,
    ):
        queryset = Observation.objects.select_related("datastream__monitoring_site")
        if latest:
            queryset = queryset.filter(phenomenon_time=F("datastream__phenomenon_end_time"))

        if select_related:
            queryset = queryset.select_related(*select_related)
        if datastream_id:
            queryset = queryset.filter(id=uid, datastream__id=datastream_id)
        else:
            queryset = queryset.filter(id=uid)

        queryset = principal.annotate_permissions(queryset)

        try:
            observation = queryset.get()
        except Observation.DoesNotExist:
            raise NotFoundError("Observation does not exist")

        if not principal.can_view(observation):
            raise NotFoundError("Observation does not exist")

        if action != "view" and not getattr(principal, f"can_{action}")(observation):
            raise PermissionDeniedError(
                f"You do not have permission to {action} this observation"
            )

        return observation

    def _resolve_datastream_and_workspace(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        datastream_id: uuid.UUID,
    ):
        datastream = datastream_service.get_datastream_for_action(
            principal, datastream_id, action="view"
        )
        workspace, _ = self.get_workspace(
            principal=principal, workspace_id=datastream.monitoring_site.workspace_id
        )

        return datastream, workspace

    @staticmethod
    def _validate_result_qualifiers(
        principal: User | ServiceAccount | AnonymousPrincipal,
        workspace_id: uuid.UUID,
        codes,
    ) -> None:
        if not codes:
            return

        valid_codes = set(
            principal.filter_by_permission(
                ResultQualifier.objects.filter(
                    Q(workspace_id=workspace_id) | Q(workspace__isnull=True)
                ).filter(name__in=codes),
                "can_view",
            ).values_list("name", flat=True)
        )
        invalid_codes = set(codes) - valid_codes
        if invalid_codes:
            raise BadRequestError(
                f"Invalid result qualifiers: {', '.join(sorted(invalid_codes))}",
            )

    @staticmethod
    def sum_datastream_value_count(
        principal: User | ServiceAccount | AnonymousPrincipal,
        datastream_ids: list[uuid.UUID],
        bbox: Optional[BoundingBox] = None,
    ) -> int:
        """
        Exact observation count for the given datastreams (or every datastream whose
        observations the principal can view if none are given), optionally limited to
        datastreams whose monitoring site lies inside a bounding box, via Datastream's
        maintained value_count rather than a COUNT(*) over Observation.

        Datastreams are matched on Observation view permission rather than Datastream
        view permission, so datastreams with restricted data download don't count toward
        observations the principal can't see. The permission is evaluated on the datastream
        rows themselves, so the Observation table is never read.
        """

        queryset = (
            Datastream.objects.filter(id__in=datastream_ids)
            if datastream_ids
            else Datastream.objects
        )
        queryset = DatastreamAPIService.apply_site_bbox(principal, queryset, bbox)
        queryset = principal.filter_by_permission(
            queryset, "can_view", resource_type=Observation
        )

        return queryset.aggregate(total=Sum("value_count"))["total"] or 0

    def list(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        response: HttpResponse,
        offset: Optional[int] = None,
        limit: Optional[int] = None,
        sortby: Optional[list[str]] = None,
        filtering: Optional[dict] = None,
        profile: Optional[str] = None,
        properties: Optional[list[str]] = None,
        include: Optional[list[str]] = None,
        bbox: Optional[BoundingBox] = None,
        datetime_interval: Optional[TimeInterval] = None,
        latest: bool = False,
    ):
        """
        A page of the observations that match the filters, or with latest=True, of each datastream's latest
        observation(s). A latest observation's phenomenon time equals its datastream's phenomenon_end_time, so then
        the datetime filter matches datastreams whose latest observation falls in the interval.
        """

        requested_includes = self.resolve_include_set(include)

        queryset = Observation.objects.all()
        if latest:
            queryset = queryset.filter(phenomenon_time=F("datastream__phenomenon_end_time"))

        for name, lookup in DATASTREAM_FILTERS.items():
            if filtering.get(name):
                queryset = self.apply_filters(queryset, lookup, filtering[name])

        for name, field_name in DATASTREAM_TAG_FILTERS.items():
            queryset = self.apply_tag_filter(queryset, filtering.get(name), field_name)

        if "datastream_id" in filtering:
            queryset = self.apply_filters(queryset, "datastream_id", filtering["datastream_id"])

        queryset = self.apply_datetime_instant(queryset, datetime_interval, "phenomenon_time")

        if filtering.get("result_qualifiers"):
            code_filter = Q()
            for code in filtering["result_qualifiers"]:
                code_filter |= Q(result_qualifiers__contains=[code])
            queryset = queryset.filter(code_filter)

        if filtering.get("min_z") is not None:
            queryset = queryset.filter(z__gte=filtering["min_z"])
        if filtering.get("max_z") is not None:
            queryset = queryset.filter(z__lte=filtering["max_z"])

        if bbox is not None:
            queryset = queryset.filter(
                datastream_id__in=DatastreamAPIService.apply_site_bbox(
                    principal, Datastream.objects, bbox
                ).values("id")
            )

        queryset, _ = self.apply_search(queryset, filtering.get("q"), field=None)

        queryset = principal.filter_by_permission(queryset, "can_view")

        narrowed = (
            latest
            or any(filtering.get(name) for name in (*DATASTREAM_FILTERS, *DATASTREAM_TAG_FILTERS))
            or datetime_interval is not None
            or bool(filtering.get("result_qualifiers"))
            or filtering.get("min_z") is not None
            or filtering.get("max_z") is not None
            or queryset.query.is_empty()
        )
        count = (
            self.resolve_count(queryset)
            if narrowed
            else self.sum_datastream_value_count(principal, filtering.get("datastream_id") or [], bbox)
        )

        # TODO: Can't really fix this until PostgreSQL 18 UUID v7 support
        checksum_result = queryset.aggregate(
            max_id=Max(
                Func(
                    F("id"),
                    function="CAST",
                    template="%(function)s(%(expressions)s AS text)",
                )
            )
        )
        checksum_uuid = (
            uuid.UUID(checksum_result["max_id"]) if checksum_result["max_id"] else None
        )

        queryset = self.apply_sorting(
            queryset,
            sortby,
            list(get_args(ObservationSortByFields)),
            default_sortby=("datastream_id", "z") if latest else ("datastream_id", "phenomenon_time", "z"),
        )

        queryset, meta = self.apply_pagination(queryset, offset, limit, count=count)
        response["X-Checksum"] = self.generate_checksum(checksum_uuid, meta.number_matched)

        if profile in ("row", "column"):
            return self.grouped_values(queryset, meta, profile, properties, include, principal)

        # Plain alias-keyed dicts from one values_list query. Validating model instances here is far slower, and
        # included resources depend only on each row's datastream and result qualifiers (see included_from_rows).
        rows = list(
            queryset.values_list(
                "id", "phenomenon_time", "z", "result", "result_qualifiers", "datastream_id",
                OBSERVATION_GROUP_WORKSPACE_FIELD,
            )
        )
        return {
            "data": [
                {
                    "id": observation_id,
                    "phenomenonTime": phenomenon_time,
                    "z": float(z) if z is not None else None,
                    "result": result,
                    "resultQualifiers": result_qualifiers,
                    "datastreamId": datastream_id,
                    "workspaceId": workspace_id,
                }
                for observation_id, phenomenon_time, z, result, result_qualifiers, datastream_id, workspace_id in rows
            ],
            "meta": meta,
            "included": self.included_from_rows(
                ((row[5], row[4]) for row in rows), include, requested_includes, principal
            ),
        }

    def included_from_rows(
        self,
        rows,
        include: Optional[list[str]],
        requested_includes: set[str],
        principal: User | ServiceAccount | AnonymousPrincipal,
    ) -> Optional[dict]:
        """
        Resolves a page's included resources from its (datastream ID, result qualifiers) rows, without loading its
        observations. Every observation include (datastream.*, workspace.*, resultQualifiers.*) depends only on those
        two values, so they're resolved from one unsaved stand-in observation per distinct pair, attached to the
        page's datastreams, which are loaded once with the include joins.
        """

        if not requested_includes:
            return None

        pairs = dict.fromkeys((datastream_id, tuple(qualifiers or ())) for datastream_id, qualifiers in rows)
        if not pairs:
            return {}

        select_paths = {
            path.removeprefix("datastream__")
            for path in [
                "datastream__monitoring_site",
                *self.resolve_select_related_paths(requested_includes, self.INCLUDE_RELATIONS),
            ]
            if path.startswith("datastream__")
        }
        datastreams = Datastream.objects.select_related(*select_paths).in_bulk(
            {datastream_id for datastream_id, _ in pairs}
        )
        stand_ins = [
            Observation(datastream=datastreams[datastream_id], result_qualifiers=list(qualifiers))
            for datastream_id, qualifiers in pairs
            if datastream_id in datastreams
        ]

        return self.resolve_includes(stand_ins, include, self.INCLUDE_RELATIONS, principal)

    def grouped_values(
        self,
        queryset,
        meta,
        profile: Literal["row", "column"],
        properties: Optional[list[str]],
        include: Optional[list[str]],
        principal: User | ServiceAccount | AnonymousPrincipal,
    ):
        """
        A page of observations as groups of their selected property values per datastream, in the order each
        datastream first appears on the page, with each group's values in page order. Only the selected properties are
        read, and with included resources each observation's result qualifiers, to resolve what they include.
        """

        selected = [name for name in OBSERVATION_GROUP_FIELDS if properties is None or name in properties]
        z_position = selected.index("z") if "z" in selected else None
        with_workspace = properties is None or "workspaceId" in properties
        lookups = [
            "datastream_id",
            *([OBSERVATION_GROUP_WORKSPACE_FIELD] if with_workspace else []),
            *(OBSERVATION_GROUP_FIELDS[name] for name in selected),
        ]
        offset = 2 if with_workspace else 1
        qualifiers_position = None
        if include:
            qualifiers_position = len(lookups)
            lookups.append("result_qualifiers")

        rows = list(queryset.values_list(*lookups))
        entries = (
            (row[0], row[1] if with_workspace else None, list(row[offset:qualifiers_position]))
            for row in rows
        )
        included = (
            self.included_from_rows(
                ((row[0], row[qualifiers_position]) for row in rows),
                include,
                self.resolve_include_set(include),
                principal,
            )
            if include
            else None
        )

        groups: dict[uuid.UUID, tuple[Optional[uuid.UUID], list[list]]] = {}
        for datastream_id, workspace_id, values in entries:
            if z_position is not None and values[z_position] is not None:
                values[z_position] = float(values[z_position])
            groups.setdefault(datastream_id, (workspace_id, []))[1].append(values)

        returned = sum(len(rows) for _, rows in groups.values())

        if profile == "row":
            data = [
                ObservationRowResponse(datastream_id=datastream_id, workspace_id=workspace_id, fields=selected, rows=rows)
                for datastream_id, (workspace_id, rows) in groups.items()
            ]
            return PaginatedResponse[ObservationRowResponse](data=data, meta=meta, included=included, returned=returned)

        data = [
            ObservationColumnResponse(
                datastream_id=datastream_id,
                workspace_id=workspace_id,
                columns=ObservationColumns(**{name: list(column) for name, column in zip(selected, zip(*rows))}),
            )
            for datastream_id, (workspace_id, rows) in groups.items()
        ]

        return PaginatedResponse[ObservationColumnResponse](data=data, meta=meta, included=included, returned=returned)

    def get_item(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        datastream_id: Optional[uuid.UUID] = None,
        include: Optional[list[str]] = None,
        latest: bool = False,
    ):
        observation = self.get_observation_for_action(
            principal=principal,
            uid=uid,
            action="view",
            datastream_id=datastream_id,
            select_related=self.resolve_select_related_paths(self.resolve_include_set(include), self.INCLUDE_RELATIONS),
            latest=latest,
        )

        return {
            "data": ObservationResponse.model_validate(observation),
            "included": self.resolve_includes(
                [observation], include, self.INCLUDE_RELATIONS, principal
            ),
        }

    def create(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        data: ObservationPostBody,
        datastream_id: uuid.UUID,
        update_datastream_statistics: bool = True,
    ):
        datastream, workspace = self._resolve_datastream_and_workspace(
            principal, datastream_id
        )

        if not principal.can_create("Observation", workspace=workspace):
            raise PermissionDeniedError(
                "You do not have permission to create this observation"
            )

        observation = Observation(
            pk=data.id,
            datastream=datastream,
            z=normalize_z_values(datastream, [data.z])[0],
            **data.dict(include=set(ObservationFields.model_fields.keys()), exclude=["z", "result_qualifiers"]),
        )
        observation.result = normalize_result(observation.result, datastream.no_data_value)
        observation.full_clean()

        try:
            observation.save()
        except (
            IntegrityError,
            UniqueViolation,
        ):
            raise ConflictError("Duplicate phenomenonTime or ID found on this datastream.")

        self._validate_result_qualifiers(
            principal, datastream.monitoring_site.workspace_id, data.result_qualifiers
        )
        if data.result_qualifiers:
            observation.result_qualifiers = data.result_qualifiers
            observation.save(update_fields=["result_qualifiers"])

        if update_datastream_statistics is True:
            datastream_service.update_observation_statistics(
                datastream=datastream,
                fields=OBSERVATION_STATISTICS_FIELDS,
            )

        return {"id": observation.id}

    def delete(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        datastream_id: Optional[uuid.UUID] = None,
        update_datastream_statistics: bool = True,
    ):
        observation = self.get_observation_for_action(
            principal=principal,
            uid=uid,
            action="delete",
            datastream_id=datastream_id,
        )
        datastream = observation.datastream
        observation.delete()

        if update_datastream_statistics is True:
            datastream_service.update_observation_statistics(
                datastream=datastream,
                fields=OBSERVATION_STATISTICS_FIELDS,
            )

    def bulk_create(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        data: ObservationBulkPostBody | ObservationBulkColumnarPostBody,
        datastream_id: uuid.UUID,
        mode: Literal["insert", "append", "backfill", "replace"],
        update_datastream_statistics: bool = True,
        phenomenon_time_start: Optional[datetime] = None,
        phenomenon_time_end: Optional[datetime] = None,
    ):
        has_range = phenomenon_time_start is not None or phenomenon_time_end is not None
        if has_range and mode != "replace":
            raise BadRequestError("A phenomenon time range only applies to replace mode")
        if (phenomenon_time_start is None) != (phenomenon_time_end is None):
            raise BadRequestError(
                "Give both phenomenonTimeStart and phenomenonTimeEnd, or neither"
            )

        datastream, workspace = self._resolve_datastream_and_workspace(
            principal, datastream_id
        )

        if not principal.can_create("Observation", workspace=workspace):
            raise PermissionDeniedError(
                "You do not have permission to create these observations"
            )

        required_fields = {"phenomenonTime", "result"}
        if not required_fields.issubset(set(data.fields)):
            raise BadRequestError("Missing required observation fields")

        if not data.data and mode != "replace":
            return

        field_map = {field: idx for idx, field in enumerate(data.fields)}
        idx_phenomenon = field_map["phenomenonTime"]
        idx_result = field_map["result"]
        idx_z = field_map.get("z")

        no_data_value = datastream.no_data_value
        z_values = normalize_z_values(
            datastream, [row[idx_z] if idx_z is not None else None for row in data.data]
        )

        observation_records = [
            Observation(
                datastream_id=datastream_id,
                phenomenon_time=row[idx_phenomenon],
                z=z,
                result=normalize_result(row[idx_result], no_data_value),
            )
            for row, z in zip(data.data, z_values)
        ]

        if "resultQualifiers" in data.fields:
            idx_result_qualifiers = field_map["resultQualifiers"]
            result_qualifier_set = {
                code for row in data.data for code in row[idx_result_qualifiers]
            }
            self._validate_result_qualifiers(
                principal, datastream.monitoring_site.workspace_id, result_qualifier_set
            )
            for obs, row in zip(observation_records, data.data):
                obs.result_qualifiers = row[idx_result_qualifiers]

        if mode == "append" and datastream.phenomenon_end_time:
            if (
                min(obs.phenomenon_time for obs in observation_records)
                < datastream.phenomenon_end_time
            ):
                raise BadRequestError(
                    "All observations must occur at or after the datastream's end time for append mode",
                )

        elif mode == "backfill" and datastream.phenomenon_begin_time:
            if (
                max(obs.phenomenon_time for obs in observation_records)
                > datastream.phenomenon_begin_time
            ):
                raise BadRequestError(
                    "All observations must occur at or before the datastream's begin time for backfill mode",
                )

        elif mode == "replace":
            # Without an explicit range, replace the span the upload covers.
            if phenomenon_time_start is None:
                if not observation_records:
                    raise BadRequestError(
                        "Replace mode needs observations or a phenomenon time range"
                    )
                phenomenon_time_start = min(
                    obs.phenomenon_time for obs in observation_records
                )
                phenomenon_time_end = max(
                    obs.phenomenon_time for obs in observation_records
                )
            self.bulk_delete(
                principal=principal,
                data=ObservationBulkDeleteBody(
                    datastream_id=datastream_id,
                    phenomenon_time_start=phenomenon_time_start,
                    phenomenon_time_end=phenomenon_time_end,
                ),
                datastream_id=datastream_id,
                update_datastream_statistics=False,
            )

        try:
            Observation.objects.bulk_copy(observation_records)
        except (
            IntegrityError,
            UniqueViolation,
        ):
            raise ConflictError("Duplicate observation found on this datastream.")

        if update_datastream_statistics is True:
            datastream_service.update_observation_statistics(
                datastream=datastream,
                fields=OBSERVATION_STATISTICS_FIELDS,
            )

    def bulk_delete(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        data: ObservationBulkDeleteBody,
        datastream_id: uuid.UUID,
        update_datastream_statistics: bool = True,
    ):
        datastream, workspace = self._resolve_datastream_and_workspace(
            principal, datastream_id
        )

        if not principal.has_permission(
            workspace, resource_type="Observation", permission_field="can_delete"
        ):
            raise PermissionDeniedError(
                "You do not have permission to delete these observations"
            )

        queryset = Observation.objects.filter(datastream=datastream)

        if data.phenomenon_time_start is not None:
            queryset = queryset.filter(phenomenon_time__gte=data.phenomenon_time_start)
        if data.phenomenon_time_end is not None:
            queryset = queryset.filter(phenomenon_time__lte=data.phenomenon_time_end)

        queryset.delete()

        if update_datastream_statistics is True:
            datastream_service.update_observation_statistics(
                datastream=datastream,
                fields=OBSERVATION_STATISTICS_FIELDS,
            )

    @staticmethod
    def generate_checksum(checksum_uuid, checksum_count):
        uuid_bytes = checksum_uuid.bytes if checksum_uuid else b"\x00" * 16
        count_bytes = checksum_count.to_bytes(
            (checksum_count.bit_length() + 7) // 8 or 1, byteorder="big"
        )

        payload = uuid_bytes + count_bytes
        return hashlib.sha256(payload).hexdigest()[:16]

    def get_checksum(
        self,
        datastream: Datastream,
        phenomenon_time_start: Optional[datetime] = None,
        phenomenon_time_end: Optional[datetime] = None,
    ) -> str:
        queryset = Observation.objects.filter(datastream=datastream)

        if phenomenon_time_start is not None:
            queryset = queryset.filter(phenomenon_time__gte=phenomenon_time_start)
        if phenomenon_time_end is not None:
            queryset = queryset.filter(phenomenon_time__lte=phenomenon_time_end)

        # TODO: Can't really fix this until PostgreSQL 18 UUID v7 support
        result = queryset.aggregate(
            max_id=Max(
                Func(
                    F("id"),
                    function="CAST",
                    template="%(function)s(%(expressions)s AS text)",
                )
            ),
            count=Count("id"),
        )
        checksum_uuid = uuid.UUID(result["max_id"]) if result["max_id"] else None

        return self.generate_checksum(checksum_uuid, result["count"])
