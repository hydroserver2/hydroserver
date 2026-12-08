from dataclasses import dataclass, field
from typing import Literal, Mapping, Optional

from interfaces.api.geometry import GeometrySource, PointGeometry, SiteExtent, SiteLocation

ItemType = Literal["feature", "resource"]

DOCS_URL = "https://hydroserver.org"


def openapi_tag(name: str, description: str, docs_path: str) -> dict:
    """An OpenAPI Tag Object that links to a page of the HydroServer documentation."""

    return {
        "name": name,
        "description": description,
        "externalDocs": {"description": "HydroServer documentation", "url": f"{DOCS_URL}{docs_path}"},
    }


@dataclass(frozen=True)
class FeatureType:
    """What makes a collection's items features: the schema of their properties and where their geometry comes from."""

    properties_schema: str
    geometry: Optional[GeometrySource] = None


@dataclass(frozen=True)
class CollectionDefinition:
    """
    An OGC API collection, served at /collections/{id} with its items at /collections/{id}/items.

    The router is an import path rather than a Router, so modules the views import (such as the
    response schemas) can use the registry without a circular import. So is item_schema, the response schema of
    one item, whose properties are the columns of CSV responses.

    The title and description also describe the collection's tag in the OpenAPI document, which links
    to docs_path on the documentation site, so the title must match the tag of the collection's
    router. subresource_tags describe the tags of routers mounted under the collection's items.
    """

    id: str
    title: str
    description: str
    docs_path: str
    router: str
    item_schema: str
    feature: Optional[FeatureType] = None
    formats: Mapping[str, tuple[str, ...]] = field(
        default_factory=lambda: {"json": (), "csv": ("annotated",), "csvw": ()}
    )
    subresource_tags: tuple[dict, ...] = ()

    @property
    def default_format(self) -> str:
        return next(iter(self.formats))

    @property
    def openapi_tags(self) -> tuple[dict, ...]:
        """The OpenAPI tags of the collection's operations: its own, then its sub-resources'."""

        return (openapi_tag(self.title, self.description, self.docs_path), *self.subresource_tags)

    @property
    def item_type(self) -> ItemType:
        return "feature" if self.feature is not None else "resource"


VIEWS = "interfaces.api.views"
SCHEMAS = "interfaces.api.schemas"

COLLECTIONS: tuple[CollectionDefinition, ...] = (
    CollectionDefinition(
        id="workspaces",
        title="Workspaces",
        description="Workspaces that own monitoring sites, datastreams, and other data, and "
        "control who can access them.",
        docs_path="/introduction/key-concepts/workspaces-and-access-control#workspaces",
        router=f"{VIEWS}.iam.workspace.workspace_router",
        item_schema=f"{SCHEMAS}.iam.workspace.WorkspaceResponse",
        subresource_tags=(
            openapi_tag(
                "Collaborators",
                "Users and service accounts that hold a role in a workspace.",
                "/user-guides/how-to/managing-access-control#adding-collaborators-to-a-workspace",
            ),
            openapi_tag(
                "Service Accounts",
                "Accounts that let automated clients authenticate to a workspace with an API key.",
                "/user-guides/how-to/managing-access-control#service-accounts-and-api-keys",
            ),
        ),
        feature=FeatureType(f"{SCHEMAS}.iam.workspace.WorkspaceProperties", geometry=SiteExtent()),
        formats={"json": (), "geojson": (), "csv": ("annotated",), "csvw": ()},
    ),
    CollectionDefinition(
        id="roles",
        title="Roles",
        description="Roles that grant collaborators and service accounts permissions within "
        "a workspace.",
        docs_path="/introduction/key-concepts/workspaces-and-access-control#user-roles",
        router=f"{VIEWS}.iam.role.role_router",
        item_schema=f"{SCHEMAS}.iam.role.RoleResponse",
    ),
    CollectionDefinition(
        id="monitoring-sites",
        title="Monitoring Sites",
        description="Locations where observations are collected, with WGS 84 coordinates.",
        docs_path="/introduction/key-concepts/monitoring-sites",
        router=f"{VIEWS}.sta.monitoring_site.monitoring_site_router",
        item_schema=f"{SCHEMAS}.sta.monitoring_site.MonitoringSiteResponse",
        feature=FeatureType(f"{SCHEMAS}.sta.monitoring_site.MonitoringSiteProperties", geometry=PointGeometry()),
        formats={"json": (), "geojson": (), "csv": ("annotated",), "csvw": ()},
    ),
    CollectionDefinition(
        id="monitoring-site-types",
        title="Monitoring Site Types",
        description="Controlled vocabulary of monitoring site types.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.monitoring_site_type.monitoring_site_type_router",
        item_schema=f"{SCHEMAS}.sta.monitoring_site_type.MonitoringSiteTypeResponse",
    ),
    CollectionDefinition(
        id="linked-resource-types",
        title="Linked Resource Types",
        description="Controlled vocabulary of types for files and links attached to monitoring "
        "sites and datastreams.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.linked_resource_type.linked_resource_type_router",
        item_schema=f"{SCHEMAS}.sta.linked_resource_type.LinkedResourceTypeResponse",
    ),
    CollectionDefinition(
        id="datastreams",
        title="Datastreams",
        description="Time series or vertical profiles of observations of one observed property at a monitoring site.",
        docs_path="/introduction/key-concepts/datastreams",
        router=f"{VIEWS}.sta.datastream.datastream_router",
        item_schema=f"{SCHEMAS}.sta.datastream.DatastreamResponse",
        feature=FeatureType(f"{SCHEMAS}.sta.datastream.DatastreamProperties", geometry=SiteLocation()),
        formats={"json": (), "geojson": (), "csv": ("annotated",), "csvw": ()},
    ),
    CollectionDefinition(
        id="datastream-statuses",
        title="Datastream Statuses",
        description="Controlled vocabulary of datastream statuses.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.datastream_status.datastream_status_router",
        item_schema=f"{SCHEMAS}.sta.datastream_status.DatastreamStatusResponse",
    ),
    CollectionDefinition(
        id="z-references",
        title="Z References",
        description="Controlled vocabulary of vertical datums that profile coverage datastreams measure z from.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.z_reference.z_reference_router",
        item_schema=f"{SCHEMAS}.sta.z_reference.ZReferenceResponse",
    ),
    CollectionDefinition(
        id="aggregation-statistics",
        title="Aggregation Statistics",
        description="Controlled vocabulary of statistics used to aggregate datastream results.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.aggregation_statistic.aggregation_statistic_router",
        item_schema=f"{SCHEMAS}.sta.aggregation_statistic.AggregationStatisticResponse",
    ),
    CollectionDefinition(
        id="observations",
        title="Observations",
        description="Individual timestamped results recorded in datastreams.",
        docs_path="/introduction/key-concepts/observations",
        router=f"{VIEWS}.sta.observation.observation_router",
        item_schema=f"{SCHEMAS}.sta.observation.ObservationResponse",
        feature=FeatureType(
            f"{SCHEMAS}.sta.observation.ObservationProperties",
            geometry=SiteLocation("datastreamId", site_lookup="datastreams__id"),
        ),
        formats={"json": ("row", "column"), "geojson": (), "csv": ("annotated",), "csvw": ()},
    ),
    CollectionDefinition(
        id="latest-observations",
        title="Latest Observations",
        description="The most recent observation of each datastream, or every observation at the latest "
        "phenomenon time of a profile coverage datastream.",
        docs_path="/introduction/key-concepts/observations",
        router=f"{VIEWS}.sta.latest_observation.latest_observation_router",
        item_schema=f"{SCHEMAS}.sta.observation.ObservationResponse",
        feature=FeatureType(
            f"{SCHEMAS}.sta.observation.ObservationProperties",
            geometry=SiteLocation("datastreamId", site_lookup="datastreams__id"),
        ),
        formats={"json": ("row", "column"), "geojson": (), "csv": ("annotated",), "csvw": ()},
    ),
    CollectionDefinition(
        id="observed-properties",
        title="Observed Properties",
        description="Phenomena that datastreams observe, such as discharge or water temperature.",
        docs_path="/introduction/key-concepts/datastreams#metadata-types",
        router=f"{VIEWS}.sta.observed_property.observed_property_router",
        item_schema=f"{SCHEMAS}.sta.observed_property.ObservedPropertyResponse",
    ),
    CollectionDefinition(
        id="observed-property-types",
        title="Observed Property Types",
        description="Controlled vocabulary of observed property types.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.observed_property_type.observed_property_type_router",
        item_schema=f"{SCHEMAS}.sta.observed_property_type.ObservedPropertyTypeResponse",
    ),
    CollectionDefinition(
        id="units",
        title="Units",
        description="Units of measure for datastream results.",
        docs_path="/introduction/key-concepts/datastreams#metadata-types",
        router=f"{VIEWS}.sta.unit.unit_router",
        item_schema=f"{SCHEMAS}.sta.unit.UnitResponse",
    ),
    CollectionDefinition(
        id="unit-types",
        title="Unit Types",
        description="Controlled vocabulary of unit types.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.unit_type.unit_type_router",
        item_schema=f"{SCHEMAS}.sta.unit_type.UnitTypeResponse",
    ),
    CollectionDefinition(
        id="methods",
        title="Methods",
        description="Sensors and procedures used to produce datastream results.",
        docs_path="/introduction/key-concepts/datastreams#metadata-types",
        router=f"{VIEWS}.sta.method.method_router",
        item_schema=f"{SCHEMAS}.sta.method.MethodResponse",
    ),
    CollectionDefinition(
        id="method-types",
        title="Method Types",
        description="Controlled vocabulary of method types.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.method_type.method_type_router",
        item_schema=f"{SCHEMAS}.sta.method_type.MethodTypeResponse",
    ),
    CollectionDefinition(
        id="processing-levels",
        title="Processing Levels",
        description="Levels of quality control and processing applied to datastream results.",
        docs_path="/introduction/key-concepts/datastreams#metadata-types",
        router=f"{VIEWS}.sta.processing_level.processing_level_router",
        item_schema=f"{SCHEMAS}.sta.processing_level.ProcessingLevelResponse",
    ),
    CollectionDefinition(
        id="result-qualifiers",
        title="Result Qualifiers",
        description="Codes that qualify individual observation results.",
        docs_path="/introduction/key-concepts/datastreams#metadata-types",
        router=f"{VIEWS}.sta.result_qualifier.result_qualifier_router",
        item_schema=f"{SCHEMAS}.sta.result_qualifier.ResultQualifierResponse",
    ),
    CollectionDefinition(
        id="sampled-mediums",
        title="Sampled Mediums",
        description="Controlled vocabulary of the media that datastreams sample, such as surface "
        "water or air.",
        docs_path="/references/data-dictionary#controlled-vocabulary-tables",
        router=f"{VIEWS}.sta.sampled_medium.sampled_medium_router",
        item_schema=f"{SCHEMAS}.sta.sampled_medium.SampledMediumResponse",
    ),
    CollectionDefinition(
        id="etl-data-connections",
        title="ETL Data Connections",
        description="Sources that ETL tasks extract data from.",
        docs_path="/user-guides/how-to/job-orchestration-ingestion",
        router=f"{VIEWS}.etl.data_connection.data_connection_router",
        item_schema=f"{SCHEMAS}.etl.data_connection.DataConnectionResponse",
    ),
    CollectionDefinition(
        id="etl-tasks",
        title="ETL Tasks",
        description="Scheduled jobs that load observations from data connections into datastreams.",
        docs_path="/user-guides/how-to/job-orchestration-ingestion",
        router=f"{VIEWS}.etl.task.etl_task_router",
        item_schema=f"{SCHEMAS}.etl.task.EtlTaskResponse",
    ),
    CollectionDefinition(
        id="etl-mappings",
        title="ETL Mappings",
        description="Mappings from source identifiers in extracted data to target datastreams.",
        docs_path="/user-guides/how-to/job-orchestration-ingestion",
        router=f"{VIEWS}.etl.mapping.etl_mapping_router",
        item_schema=f"{SCHEMAS}.etl.mapping.EtlMappingResponse",
    ),
    CollectionDefinition(
        id="data-product-rating-curves",
        title="Data Product Rating Curves",
        description="Rating curves used by data product transformations.",
        docs_path="/user-guides/how-to/job-orchestration-aggregation",
        router=f"{VIEWS}.products.rating_curve.rating_curve_router",
        item_schema=f"{SCHEMAS}.products.rating_curve.RatingCurveResponse",
    ),
    CollectionDefinition(
        id="data-product-tasks",
        title="Data Product Tasks",
        description="Scheduled jobs that derive datastreams from other datastreams.",
        docs_path="/user-guides/how-to/job-orchestration-aggregation",
        router=f"{VIEWS}.products.task.data_product_task_router",
        item_schema=f"{SCHEMAS}.products.task.DataProductTaskResponse",
    ),
    CollectionDefinition(
        id="data-product-transformations",
        title="Data Product Transformations",
        description="Transformations that data product tasks apply to input datastreams.",
        docs_path="/user-guides/how-to/job-orchestration-aggregation",
        router=f"{VIEWS}.products.transformation.data_product_transformation_router",
        item_schema=f"{SCHEMAS}.products.transformation.DataProductTransformationResponse",
    ),
    CollectionDefinition(
        id="monitoring-tasks",
        title="Monitoring Tasks",
        description="Scheduled jobs that check datastreams against monitoring rules.",
        docs_path="/user-guides/how-to/job-orchestration-quality",
        router=f"{VIEWS}.monitoring.task.monitoring_task_router",
        item_schema=f"{SCHEMAS}.monitoring.task.MonitoringTaskResponse",
    ),
    CollectionDefinition(
        id="monitoring-rules",
        title="Monitoring Rules",
        description="Conditions that monitoring tasks check datastreams against.",
        docs_path="/user-guides/how-to/job-orchestration-quality",
        router=f"{VIEWS}.monitoring.rule.monitoring_rule_router",
        item_schema=f"{SCHEMAS}.monitoring.rule.MonitoringRuleResponse",
    ),
    CollectionDefinition(
        id="quality-control-histories",
        title="Quality Control Histories",
        description="Records of quality control sessions applied to datastreams.",
        docs_path="/user-guides/how-to/quality-controlling-data",
        router=f"{VIEWS}.quality.history.qc_history_router",
        item_schema=f"{SCHEMAS}.quality.history.QualityControlHistoryResponse",
        subresource_tags=(
            openapi_tag(
                "Quality Control Sessions",
                "Rounds of quality control edits to a datastream over a time range.",
                "/user-guides/how-to/quality-controlling-data#the-edit-history-panel",
            ),
            openapi_tag(
                "Quality Control Operations",
                "The ordered quality control steps in a session.",
                "/user-guides/how-to/quality-controlling-data#the-qc-operations-panel-by-panel",
            ),
        ),
    ),
)

_COLLECTIONS_BY_ID = {collection.id: collection for collection in COLLECTIONS}


def get_collection(collection_id: str) -> Optional[CollectionDefinition]:
    return _COLLECTIONS_BY_ID.get(collection_id)
