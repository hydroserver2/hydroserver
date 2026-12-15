import json
import pandas as pd
from typing import Union, Optional, Literal, List, Dict, Tuple, IO, TYPE_CHECKING
from uuid import UUID
from datetime import datetime
from pydantic.alias_generators import to_camel
from hydroserverpy.api.models import Datastream, ObservationCollection
from hydroserverpy.api.utils import normalize_uuid, build_datetime_interval, sortby_to_camel
from hydroserverpy.api.models.base import HydroServerCollection
from ..base import HydroServerBaseService

if TYPE_CHECKING:
    from hydroserverpy import HydroServer
    from hydroserverpy.api.models import (
        Workspace,
        MonitoringSite,
        Unit,
        Method,
        ObservedProperty,
        ProcessingLevel,
    )

COLUMN_PROFILE = "https://hydroserver.org/profiles/observations/column"
LOADABLE_TIMESERIES_PROPERTIES = ("phenomenonTime", "result", "resultQualifiers")
LOADABLE_PROFILE_PROPERTIES = ("phenomenonTime", "z", "result", "resultQualifiers")
READ_ONLY_OBSERVATION_PROPERTIES = ("id", "workspaceId", "datastreamId")


class DatastreamService(HydroServerBaseService):
    def __init__(self, client: "HydroServer"):
        self.model = Datastream
        super().__init__(client)

    def list(
        self,
        offset: int = ...,
        limit: int = ...,
        sortby: List[str] = ...,
        workspace: Union["Workspace", UUID, str] = ...,
        monitoring_site: Union["MonitoringSite", UUID, str] = ...,
        method: Union["Method", UUID, str] = ...,
        observed_property: Union["ObservedProperty", UUID, str] = ...,
        processing_level: Union["ProcessingLevel", UUID, str] = ...,
        unit: Union["Unit", UUID, str] = ...,
        type: Literal["timeSeriesCoverage", "profileCoverage"] = ...,
        sampled_medium: str = ...,
        status: Optional[str] = ...,
        tag: Tuple[str, str] = ...,
        is_private: bool = ...,
        max_value_count: int = ...,
        min_value_count: int = ...,
        phenomenon_time_max: datetime = ...,
        phenomenon_time_min: datetime = ...,
        fetch_all: bool = False,
        *,
        z_reference: str = ...,
        z_unit: Union["Unit", UUID, str] = ...,
    ) -> HydroServerCollection:
        """
        Fetch a collection of HydroServer datastreams.
        """

        collection = super().list(
            offset=offset,
            limit=limit,
            sortby=sortby,
            workspace_id=normalize_uuid(workspace),
            monitoring_site_id=normalize_uuid(monitoring_site),
            method_id=normalize_uuid(method),
            observed_property_id=normalize_uuid(observed_property),
            processing_level_id=normalize_uuid(processing_level),
            unit_id=normalize_uuid(unit),
            type=type,
            z_reference=z_reference,
            z_unit_id=normalize_uuid(z_unit),
            sampled_medium=sampled_medium,
            status=status,
            tag=[f"{tag[0]}:{tag[1]}"] if tag is not ... else tag,
            is_private=is_private,
            max_value_count=max_value_count,
            min_value_count=min_value_count,
            datetime=build_datetime_interval(phenomenon_time_min, phenomenon_time_max),
            fetch_all=False,
        )

        collection.filters.pop("datetime", None)
        collection.filters.update({
            k: v
            for k, v in {
                "tag": tag,
                "phenomenon_time_max": phenomenon_time_max,
                "phenomenon_time_min": phenomenon_time_min,
            }.items()
            if v is not ...
        })

        if fetch_all is True:
            collection = collection.fetch_all()

        return collection

    def create(
        self,
        name: str,
        description: str,
        monitoring_site: Union["MonitoringSite", UUID, str],
        method: Union["Method", UUID, str],
        observed_property: Union["ObservedProperty", UUID, str],
        processing_level: Union["ProcessingLevel", UUID, str],
        unit: Union["Unit", UUID, str],
        sampled_medium: str,
        no_data_value: float,
        aggregation_statistic: str,
        time_aggregation_interval: float,
        time_aggregation_interval_unit: Literal["seconds", "minutes", "hours", "days"],
        intended_time_spacing: Optional[float] = None,
        intended_time_spacing_unit: Optional[
            Literal["seconds", "minutes", "hours", "days"]
        ] = None,
        status: Optional[str] = None,
        type: Literal["timeSeriesCoverage", "profileCoverage"] = "timeSeriesCoverage",
        is_private: bool = False,
        is_restricted: bool = False,
        tags: Optional[Dict[str, str]] = None,
        uid: Optional[UUID] = None,
        *,
        z_reference: Optional[str] = None,
        z_unit: Optional[Union["Unit", UUID, str]] = None,
    ) -> "Datastream":
        """Create a new datastream."""

        body = {
            "id": normalize_uuid(uid),
            "name": name,
            "description": description,
            "monitoringSiteId": normalize_uuid(monitoring_site),
            "methodId": normalize_uuid(method),
            "observedPropertyId": normalize_uuid(observed_property),
            "processingLevelId": normalize_uuid(processing_level),
            "unitId": normalize_uuid(unit),
            "type": type,
            "zReference": z_reference,
            "zUnitId": normalize_uuid(z_unit),
            "sampledMedium": sampled_medium,
            "noDataValue": no_data_value,
            "aggregationStatistic": aggregation_statistic,
            "timeAggregationInterval": time_aggregation_interval,
            "timeAggregationIntervalUnit": time_aggregation_interval_unit,
            "intendedTimeSpacing": intended_time_spacing,
            "intendedTimeSpacingUnit": intended_time_spacing_unit,
            "status": status,
            "isPrivate": is_private,
            "isRestricted": is_restricted,
            "tags": tags or {},
        }

        return super().create(**body)

    def update(
        self,
        uid: Union[UUID, str],
        name: str = ...,
        description: str = ...,
        monitoring_site: Union["MonitoringSite", UUID, str] = ...,
        monitoring_site_id: UUID = ...,
        method: Union["Method", UUID, str] = ...,
        method_id: UUID = ...,
        observed_property: Union["ObservedProperty", UUID, str] = ...,
        observed_property_id: UUID = ...,
        processing_level: Union["ProcessingLevel", UUID, str] = ...,
        processing_level_id: UUID = ...,
        unit: Union["Unit", UUID, str] = ...,
        unit_id: UUID = ...,
        type: Literal["timeSeriesCoverage", "profileCoverage"] = ...,
        sampled_medium: str = ...,
        no_data_value: float = ...,
        aggregation_statistic: str = ...,
        time_aggregation_interval: float = ...,
        time_aggregation_interval_unit: Literal[
            "seconds", "minutes", "hours", "days"
        ] = ...,
        intended_time_spacing: Optional[float] = ...,
        intended_time_spacing_unit: Optional[
            Literal["seconds", "minutes", "hours", "days"]
        ] = ...,
        status: Optional[str] = ...,
        is_private: bool = ...,
        is_restricted: bool = ...,
        tags: Dict[str, Optional[str]] = ...,
        *,
        z_reference: str = ...,
        z_unit: Union["Unit", UUID, str] = ...,
        z_unit_id: UUID = ...,
    ) -> "Datastream":
        """Update a datastream."""

        body = {
            "name": name,
            "description": description,
            "monitoringSiteId": normalize_uuid(monitoring_site if monitoring_site is not ... else monitoring_site_id),
            "methodId": normalize_uuid(method if method is not ... else method_id),
            "observedPropertyId": normalize_uuid(
                observed_property if observed_property is not ... else observed_property_id
            ),
            "processingLevelId": normalize_uuid(
                processing_level if processing_level is not ... else processing_level_id
            ),
            "unitId": normalize_uuid(unit if unit is not ... else unit_id),
            "type": type,
            "zReference": z_reference,
            "zUnitId": normalize_uuid(z_unit if z_unit is not ... else z_unit_id),
            "sampledMedium": sampled_medium,
            "noDataValue": no_data_value,
            "aggregationStatistic": aggregation_statistic,
            "timeAggregationInterval": time_aggregation_interval,
            "timeAggregationIntervalUnit": time_aggregation_interval_unit,
            "intendedTimeSpacing": intended_time_spacing,
            "intendedTimeSpacingUnit": intended_time_spacing_unit,
            "status": status,
            "isPrivate": is_private,
            "isRestricted": is_restricted,
            "tags": tags,
        }

        return super().update(uid=str(uid), **body)

    def set_tag(self, uid: Union[UUID, str], key: str, value: str) -> "Datastream":
        """Create or update a tag on a HydroServer datastream."""

        return self.update(uid=uid, tags={key: value})

    def delete_tag(self, uid: Union[UUID, str], key: str) -> "Datastream":
        """Remove a tag from a HydroServer datastream."""

        return self.update(uid=uid, tags={key: None})

    def get_observations(
        self,
        uid: Union[UUID, str],
        offset: int = ...,
        limit: int = 100000,
        sortby: List[str] = ...,
        phenomenon_time_max: datetime = ...,
        phenomenon_time_min: datetime = ...,
        result_qualifiers: str = ...,
        fetch_all: bool = False,
    ) -> ObservationCollection:
        """Retrieve observations of a datastream."""

        datastream = self.get(uid=uid)
        properties = (
            LOADABLE_PROFILE_PROPERTIES
            if datastream.type == "profileCoverage"
            else LOADABLE_TIMESERIES_PROPERTIES
        )
        params = {
            "datastreamId": str(uid),
            "offset": offset,
            "limit": limit,
            "sortby": ",".join(sortby_to_camel(o) for o in sortby) if sortby is not ... else sortby,
            "datetime": build_datetime_interval(phenomenon_time_min, phenomenon_time_max),
            "resultQualifiers": result_qualifiers,
            "profile": COLUMN_PROFILE,
            "properties": ",".join(properties),
        }
        params = {
            k: ("null" if v is None else v)
            for k, v in params.items()
            if v is not ...
        }

        path = f"/{self.client.base_route}/collections/observations/items"
        response = self.client.request("get", path, params=params)
        collection = ObservationCollection(
            datastream=datastream,
            response=response,
            sortby=sortby if sortby is not ... else None,
            filters={
                k: v
                for k, v in {
                    "phenomenon_time_max": phenomenon_time_max,
                    "phenomenon_time_min": phenomenon_time_min,
                    "result_qualifiers": result_qualifiers,
                }.items()
                if v is not ...
            },
        )
        if fetch_all is True:
            collection = collection.fetch_all()

        return collection

    def load_observations(
        self,
        uid: Union[UUID, str],
        observations: pd.DataFrame,
        mode: str = "insert",
        phenomenon_time_start: Optional[datetime] = None,
        phenomenon_time_end: Optional[datetime] = None,
    ) -> None:
        """
        Load observations to a datastream. In replace mode, the optional phenomenon time range sets
        what the server deletes in the same transaction as the insert.
        """

        observations = observations.drop(
            columns=[col for col in observations.columns if to_camel(col) in READ_ONLY_OBSERVATION_PROPERTIES]
        )

        path = f"/{self.client.base_route}/collections/observations/bulk-create"
        headers = {"Content-type": "application/json"}
        params = {"mode": mode}
        if phenomenon_time_start is not None:
            params["phenomenonTimeStart"] = phenomenon_time_start.isoformat()
        if phenomenon_time_end is not None:
            params["phenomenonTimeEnd"] = phenomenon_time_end.isoformat()
        body = {
            "datastreamId": str(uid),
            "fields": [to_camel(col) for col in observations.columns.tolist()],
            "data": observations.values.tolist()
        }

        self.client.request(
            "post", path, headers=headers, params=params, data=json.dumps(body, default=self.default_serializer)
        )

    def delete_observations(
        self,
        uid: Union[UUID, str],
        phenomenon_time_start: Optional[datetime] = None,
        phenomenon_time_end: Optional[datetime] = None,
    ) -> None:
        """Delete observations from a datastream."""

        path = f"/{self.client.base_route}/collections/observations/bulk-delete"
        headers = {"Content-type": "application/json"}
        body = {"datastreamId": str(uid)}

        if phenomenon_time_start is not None:
            body["phenomenonTimeStart"] = phenomenon_time_start
        if phenomenon_time_end is not None:
            body["phenomenonTimeEnd"] = phenomenon_time_end

        self.client.request(
            "post", path, headers=headers, data=json.dumps(body, default=self.default_serializer)
        )

    def add_linked_resource(
        self,
        uid: Union[UUID, str],
        name: str,
        type: str,
        file: Optional[IO[bytes]] = None,
        url: Optional[str] = None,
        description: Optional[str] = None,
    ) -> Dict[str, str]:
        """
        Add a linked resource to a HydroServer datastream. Exactly one of `file`/`url` must be
        given; whichever one is provided determines whether the resource is hosted by
        HydroServer or an external link.
        """

        path = f"/{self.client.base_route}/{self.model.get_route()}/{str(uid)}/linked-resources"
        data = {
            "name": name,
            "type": type,
        }
        if description is not None:
            data["description"] = description
        if url is not None:
            data["link"] = url

        response = self.client.request(
            "post", path, data=data, files={"file": file} if file is not None else None
        ).json()

        return self.get_linked_resource(uid=uid, linked_resource_id=response["id"])

    def get_linked_resources(
        self,
        uid: Union[UUID, str],
        offset: int = ...,
        limit: int = ...,
        type: List[str] = ...,
    ) -> List[Dict[str, str]]:
        """Get a page of linked resources associated with a HydroServer datastream."""

        params = {
            "offset": offset,
            "limit": limit,
            "type": type,
        }
        params = {k: v for k, v in params.items() if v is not ...}

        path = f"/{self.client.base_route}/{self.model.get_route()}/{str(uid)}/linked-resources"

        return self.client.request("get", path, params=params).json()["data"]

    def get_linked_resource(
        self, uid: Union[UUID, str], linked_resource_id: Union[UUID, str]
    ) -> Dict[str, str]:
        """Get a linked resource associated with a HydroServer datastream."""

        path = f"/{self.client.base_route}/{self.model.get_route()}/{str(uid)}/linked-resources/{str(linked_resource_id)}"

        return self.client.request("get", path).json()["data"]

    def update_linked_resource(
        self,
        uid: Union[UUID, str],
        linked_resource_id: Union[UUID, str],
        name: Optional[str] = None,
        type: Optional[str] = None,
        file: Optional[IO[bytes]] = None,
        url: Optional[str] = None,
        description: Optional[str] = None,
    ) -> Dict[str, str]:
        """
        Update a linked resource for a HydroServer datastream. A linked resource's mode
        (hosted file vs. external URL) cannot be changed in place.
        """

        path = f"/{self.client.base_route}/{self.model.get_route()}/{str(uid)}/linked-resources/{str(linked_resource_id)}"
        data = {}
        if name is not None:
            data["name"] = name
        if type is not None:
            data["type"] = type
        if description is not None:
            data["description"] = description
        if url is not None:
            data["link"] = url

        self.client.request(
            "patch", path, data=data, files={"file": file} if file is not None else None
        )

        return self.get_linked_resource(uid=uid, linked_resource_id=linked_resource_id)

    def delete_linked_resource(self, uid: Union[UUID, str], linked_resource_id: Union[UUID, str]) -> None:
        """Delete a linked resource from a HydroServer datastream."""

        path = f"/{self.client.base_route}/{self.model.get_route()}/{str(uid)}/linked-resources/{str(linked_resource_id)}"
        self.client.request("delete", path)
