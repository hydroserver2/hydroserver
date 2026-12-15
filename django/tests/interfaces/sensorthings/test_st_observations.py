from datetime import timezone as dt_timezone
from decimal import Decimal

import pytest
from django.utils import timezone

from core.sta.models import Observation

from tests.core.iam.factories import UserFactory, WorkspaceFactory
from tests.core.sta.factories import (
    DatastreamFactory,
    MonitoringSiteFactory,
    ObservationFactory,
    ResultQualifierFactory,
)

pytestmark = pytest.mark.django_db

OBSERVATIONS_URL = "/api/sensorthings/v1.1/Observations"
CREATE_OBSERVATIONS_URL = "/api/sensorthings/v1.1/CreateObservations"


def _detail_url(observation_id):
    return f"{OBSERVATIONS_URL}('{observation_id}')"


def _iso(dt):
    return dt.astimezone(dt_timezone.utc).isoformat()


# --- get_observations ------------------------------------------------------------------


def test_get_observations_collection_returns_200(client):
    observation = ObservationFactory()

    response = client.get(OBSERVATIONS_URL)

    assert response.status_code == 200
    assert str(observation.id) in [o["@iot.id"] for o in response.json()["value"]]


def test_get_observation_returns_200(client):
    observation = ObservationFactory()

    response = client.get(_detail_url(observation.id))

    assert response.status_code == 200
    assert response.json()["@iot.id"] == str(observation.id)


# --- restricted datastreams --------------------------------------------------------------


def _restricted_and_open_observations(owner=None):
    workspace = WorkspaceFactory(owner=owner) if owner else WorkspaceFactory()
    restricted = DatastreamFactory(
        monitoring_site=MonitoringSiteFactory(workspace=workspace), restricted=True, value_count=1
    )
    open_ = DatastreamFactory(
        monitoring_site=MonitoringSiteFactory(workspace=workspace), value_count=1
    )
    return ObservationFactory(datastream=restricted), ObservationFactory(datastream=open_)


def test_get_observations_excludes_restricted_datastream_observations_for_anonymous(client):
    restricted_observation, open_observation = _restricted_and_open_observations()

    response = client.get(f"{OBSERVATIONS_URL}?$count=true")

    assert response.status_code == 200
    ids = [o["@iot.id"] for o in response.json()["value"]]
    assert str(open_observation.id) in ids
    assert str(restricted_observation.id) not in ids
    assert response.json()["@iot.count"] == 1


def test_get_observations_includes_restricted_datastream_observations_for_owner(client):
    owner = UserFactory()
    restricted_observation, open_observation = _restricted_and_open_observations(owner)
    client.force_login(owner)

    response = client.get(f"{OBSERVATIONS_URL}?$count=true")

    assert response.status_code == 200
    ids = [o["@iot.id"] for o in response.json()["value"]]
    assert str(open_observation.id) in ids
    assert str(restricted_observation.id) in ids
    assert response.json()["@iot.count"] == 2


@pytest.mark.parametrize("params", [{}, {"$orderby": "result desc"}])
def test_get_datastream_observations_count_includes_every_observation(client, params):
    datastream = DatastreamFactory()
    ObservationFactory.create_batch(3, datastream=datastream)

    response = client.get(
        f"/api/sensorthings/v1.1/Datastreams('{datastream.id}')/Observations",
        {"$count": "true", **params},
    )

    assert response.status_code == 200
    assert response.json()["@iot.count"] == 3


def test_get_observation_returns_404_for_restricted_datastream_observation_when_anonymous(client):
    restricted_observation, _ = _restricted_and_open_observations()

    response = client.get(_detail_url(restricted_observation.id))

    assert response.status_code == 404


# --- create_observation_entity (POST /Observations) -------------------------------------


def _observation_post_body(datastream_id, **overrides):
    body = {
        "phenomenonTime": _iso(timezone.now()),
        "result": 1.23,
        "Datastream": {"@iot.id": str(datastream_id)},
    }
    body.update(overrides)
    return body


def test_post_observation_returns_403_for_anonymous(client):
    workspace = WorkspaceFactory()
    thing = MonitoringSiteFactory(workspace=workspace)
    datastream = DatastreamFactory(monitoring_site=thing)

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id),
        content_type="application/json",
    )

    assert response.status_code == 403


def test_post_observation_returns_404_for_private_datastream_when_anonymous(client):
    workspace = WorkspaceFactory(is_private=True)
    thing = MonitoringSiteFactory(workspace=workspace)
    datastream = DatastreamFactory(monitoring_site=thing)

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id),
        content_type="application/json",
    )

    assert response.status_code == 404


def test_post_observation_succeeds_for_authenticated_owner(client):
    owner = UserFactory()
    workspace = WorkspaceFactory(owner=owner)
    thing = MonitoringSiteFactory(workspace=workspace)
    datastream = DatastreamFactory(monitoring_site=thing)
    client.force_login(owner)

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id),
        content_type="application/json",
    )

    assert response.status_code == 201



@pytest.mark.parametrize("keys", [("quality_code", "result_qualifiers"), ("qualityCode", "resultQualifiers")],
                         ids=["snake_case", "camelCase"])
def test_post_observation_stores_result_quality(client, keys):
    owner = UserFactory()
    workspace = WorkspaceFactory(owner=owner)
    datastream = DatastreamFactory(monitoring_site=MonitoringSiteFactory(workspace=workspace))
    qualifier = ResultQualifierFactory(workspace=workspace)
    client.force_login(owner)

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id, resultQuality={keys[0]: "A", keys[1]: [qualifier.name]}),
        content_type="application/json",
    )

    assert response.status_code == 201
    observation = Observation.objects.get(datastream=datastream)
    assert (observation.quality_code, observation.result_qualifiers) == ("A", [qualifier.name])
    st_quality = client.get(_detail_url(observation.id)).json()["resultQuality"]
    assert st_quality == {"quality_code": "A", "result_qualifiers": [qualifier.name]}


def test_post_observation_returns_400_for_unknown_result_qualifier(client):
    owner = UserFactory()
    workspace = WorkspaceFactory(owner=owner)
    datastream = DatastreamFactory(monitoring_site=MonitoringSiteFactory(workspace=workspace))
    client.force_login(owner)

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id, resultQuality={"result_qualifiers": ["NOPE"]}),
        content_type="application/json",
    )

    assert response.status_code == 400
    assert not Observation.objects.filter(datastream=datastream).exists()

# --- create_observation_entities (POST /CreateObservations) ------------------------------


def _create_observations_body(datastream_id, **overrides):
    body = [
        {
            "Datastream": {"@iot.id": str(datastream_id)},
            "components": ["phenomenonTime", "result"],
            "dataArray": [[_iso(timezone.now()), 1.23]],
        }
    ]
    if overrides:
        body[0].update(overrides)
    return body


def test_create_observations_returns_error_marker_for_anonymous(client):
    workspace = WorkspaceFactory()
    thing = MonitoringSiteFactory(workspace=workspace)
    datastream = DatastreamFactory(monitoring_site=thing)

    response = client.post(
        CREATE_OBSERVATIONS_URL,
        data=_create_observations_body(datastream.id),
        content_type="application/json",
    )

    assert response.status_code == 201
    assert response.json() == ["error"]


def test_create_observations_succeeds_for_authenticated_owner(client):
    owner = UserFactory()
    workspace = WorkspaceFactory(owner=owner)
    thing = MonitoringSiteFactory(workspace=workspace)
    datastream = DatastreamFactory(monitoring_site=thing)
    client.force_login(owner)

    response = client.post(
        CREATE_OBSERVATIONS_URL,
        data=_create_observations_body(datastream.id),
        content_type="application/json",
    )

    assert response.status_code == 201


# --- profile coverage datastreams --------------------------------------------------------


def _profile_datastream(client):
    owner = UserFactory()
    workspace = WorkspaceFactory(owner=owner)
    client.force_login(owner)
    return DatastreamFactory(monitoring_site=MonitoringSiteFactory(workspace=workspace), profile=True)


def test_post_observation_stores_parameters_z_on_profile(client):
    datastream = _profile_datastream(client)

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id, parameters={"z": 2.5}),
        content_type="application/json",
    )

    assert response.status_code == 201
    assert Observation.objects.get(datastream=datastream).z == Decimal("2.5")
    datastream.refresh_from_db()
    assert (datastream.z_min, datastream.z_max) == (Decimal("2.5"), Decimal("2.5"))


@pytest.mark.parametrize("parameters", [None, {"z": 10**400}], ids=["missing", "huge-int"])
def test_post_observation_returns_400_without_numeric_z_on_profile(client, parameters):
    datastream = _profile_datastream(client)
    overrides = {"parameters": parameters} if parameters else {}

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id, **overrides),
        content_type="application/json",
    )

    assert response.status_code == 400
    assert not Observation.objects.exists()


def test_post_observation_returns_400_for_infinite_result(client):
    owner = UserFactory()
    workspace = WorkspaceFactory(owner=owner)
    datastream = DatastreamFactory(monitoring_site=MonitoringSiteFactory(workspace=workspace))
    client.force_login(owner)

    response = client.post(
        OBSERVATIONS_URL,
        data=_observation_post_body(datastream.id, result=float("inf")),
        content_type="application/json",
    )

    assert response.status_code == 400
    assert not Observation.objects.exists()


def test_get_observation_returns_parameters_z_on_profile(client):
    datastream = _profile_datastream(client)
    observation = ObservationFactory(datastream=datastream, z=Decimal("2.5"))

    response = client.get(_detail_url(observation.id))

    assert response.json()["parameters"] == {"z": 2.5}


def test_get_observations_pages_profile_rows_sharing_a_phenomenon_time_in_z_order(client):
    datastream = _profile_datastream(client)
    phenomenon_time = timezone.now()
    # Created out of z order, so pages come back in z order only if z breaks the phenomenon time tie.
    for z in (5, 1, 4, 2, 3, 6):
        ObservationFactory(datastream=datastream, phenomenon_time=phenomenon_time, z=Decimal(z))

    seen = []
    for skip in (0, 2, 4):
        response = client.get(f"{OBSERVATIONS_URL}?$top=2&$skip={skip}")
        assert response.status_code == 200
        seen.extend(o["parameters"]["z"] for o in response.json()["value"])

    assert seen == [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]
