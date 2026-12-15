import uuid

from django.db import models
from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVectorField
from django.conf import settings
from django.core.exceptions import ObjectDoesNotExist, ValidationError

from core.iam.permissions.registry import register_resource_type

from .mixins import LinkedResourceMixin
from .monitoring_site import MonitoringSite
from .validators import validate_tags
from .method import Method
from .unit import Unit
from .processing_level import ProcessingLevel
from .observed_property import ObservedProperty


TIME_SERIES_COVERAGE = "timeSeriesCoverage"
PROFILE_COVERAGE = "profileCoverage"

DATASTREAM_TYPE_CHOICES = (
    (TIME_SERIES_COVERAGE, "Time Series Coverage"),
    (PROFILE_COVERAGE, "Profile Coverage"),
)


class DatastreamQuerySet(models.QuerySet):
    def delete(self):
        from .observation import Observation

        Observation.objects.filter(datastream__in=self).delete()

        return super().delete()


@register_resource_type(workspace_field="monitoring_site__workspace", privacy_chain=[
    "is_private", "monitoring_site__is_private",
    "monitoring_site__workspace__is_private"
])
class Datastream(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid7, editable=False)
    name = models.CharField(max_length=200)
    description = models.TextField()
    monitoring_site = models.ForeignKey(
        MonitoringSite, on_delete=models.CASCADE, related_name="datastreams"
    )
    method = models.ForeignKey(
        Method, on_delete=models.PROTECT, related_name="datastreams"
    )
    observed_property = models.ForeignKey(
        ObservedProperty, on_delete=models.PROTECT, related_name="datastreams"
    )
    processing_level = models.ForeignKey(
        ProcessingLevel, on_delete=models.PROTECT, related_name="datastreams"
    )
    unit = models.ForeignKey(
        Unit, on_delete=models.PROTECT, related_name="datastreams"
    )
    type = models.CharField(
        max_length=255, choices=DATASTREAM_TYPE_CHOICES, default=TIME_SERIES_COVERAGE
    )
    z_reference = models.CharField(max_length=255, null=True, blank=True)
    z_unit = models.ForeignKey(
        Unit, on_delete=models.PROTECT, null=True, blank=True, related_name="z_datastreams"
    )
    status = models.CharField(max_length=255, null=True, blank=True)
    observed_area = models.CharField(max_length=255, null=True, blank=True)  # Unused
    sampled_medium = models.CharField(max_length=255)
    value_count = models.IntegerField(null=True, blank=True)
    no_data_value = models.FloatField()
    intended_time_spacing = models.FloatField(null=True, blank=True)
    intended_time_spacing_unit = models.CharField(max_length=255, null=True, blank=True)
    aggregation_statistic = models.CharField(max_length=255)
    time_aggregation_interval = models.FloatField()
    time_aggregation_interval_unit = models.CharField(max_length=255)
    phenomenon_begin_time = models.DateTimeField(null=True, blank=True)
    phenomenon_end_time = models.DateTimeField(null=True, blank=True)
    z_min = models.DecimalField(max_digits=14, decimal_places=6, null=True, blank=True)
    z_max = models.DecimalField(max_digits=14, decimal_places=6, null=True, blank=True)
    result_end_time = models.DateTimeField(null=True, blank=True)  # Unused
    result_begin_time = models.DateTimeField(null=True, blank=True)  # Unused
    is_private = models.BooleanField(default=True)
    is_restricted = models.BooleanField(default=False)
    tags = models.JSONField(default=dict, blank=True, validators=[validate_tags])
    search_vector = SearchVectorField(null=True, editable=False)

    objects = DatastreamQuerySet.as_manager()

    class Meta:
        indexes = [
            GinIndex(
                fields=["tags"],
                name="sta_datastream_tags_gin",
                opclasses=["jsonb_path_ops"],
            ),
            GinIndex(fields=["search_vector"], name="sta_datastream_search_gin"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(
                        type=TIME_SERIES_COVERAGE,
                        z_unit__isnull=True,
                        z_reference__isnull=True,
                    )
                    | models.Q(
                        type=PROFILE_COVERAGE,
                        z_unit__isnull=False,
                        z_reference__isnull=False,
                    )
                ),
                name="datastream_type_z_fields",
            )
        ]

    def __str__(self):
        return f"{self.name} — {self.id}"

    def clean(self):
        if self.type == PROFILE_COVERAGE:
            if not self.z_unit_id or not self.z_reference:
                raise ValidationError(
                    "Profile coverage datastreams require a z unit and a z reference"
                )
        elif self.z_unit_id is not None or self.z_reference is not None:
            raise ValidationError(
                "Only profile coverage datastreams can have a z unit or a z reference"
            )

        original = None if self._state.adding else Datastream.objects.filter(pk=self.pk).first()

        if original and original.type != self.type:
            raise ValidationError("Datastream type cannot be changed")

        try:
            workspace_id = self.monitoring_site.workspace_id
        except ObjectDoesNotExist:
            return

        if (
            original
            and original.monitoring_site_id != self.monitoring_site_id
            and original.monitoring_site.workspace_id != workspace_id
        ):
            raise ValidationError(
                "Cannot associate this datastream with a monitoring site in another workspace"
            )

        for field_name, label in (
            ("observed_property", "observed property"),
            ("processing_level", "processing level"),
            ("method", "method"),
            ("unit", "unit"),
            ("z_unit", "z unit"),
        ):
            if not getattr(self, f"{field_name}_id"):
                continue

            try:
                related = getattr(self, field_name)
            except ObjectDoesNotExist:
                continue

            if related.workspace_id not in (workspace_id, None):
                raise ValidationError(
                    f"The provided {label} cannot be associated with this datastream"
                )

    def ensure_time_series(self, role: str):
        """
        Rejects profile coverage datastreams where a feature only supports time series, such as ETL, data products,
        quality control and monitoring, which all assume one value per timestamp.
        """

        if self.type != TIME_SERIES_COVERAGE:
            raise ValidationError(f"Profile coverage datastreams are not supported as {role}.")

    def delete(self, *args, **kwargs):
        return type(self).objects.filter(pk=self.pk).delete()


def datastream_file_attachment_storage_path(instance, filename):
    return f"datastreams/{instance.datastream.id}/{instance.id}/{filename}"


class DatastreamLinkedResource(LinkedResourceMixin, models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid7, editable=False)
    datastream = models.ForeignKey(
        Datastream,
        related_name="datastream_linked_resources",
        on_delete=models.CASCADE,
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)
    type = models.CharField(max_length=200)
    file = models.FileField(
        upload_to=datastream_file_attachment_storage_path, blank=True, default="", max_length=350
    )
    url = models.URLField(blank=True, default="", max_length=2000)

    def __str__(self):
        return f"{self.name} - {self.id}"

    @property
    def link(self):
        if self.url:
            return self.url

        storage = self.file.storage

        try:
            file_link = storage.url(self.file.name, expire=3600)
        except TypeError:
            file_link = storage.url(self.file.name)

        if settings.MEDIA_STORAGE_IS_LOCAL:
            file_link = settings.PROXY_BASE_URL + file_link

        return file_link

    class Meta:
        unique_together = ("datastream", "name")
        constraints = [
            models.CheckConstraint(
                condition=(
                    (models.Q(file="") & ~models.Q(url="")) |
                    (~models.Q(file="") & models.Q(url=""))
                ),
                name="datastream_linked_resource_file_xor_url",
            )
        ]
