"""
Rebuild sta search vectors with the simple text search config.

Search matches each word as typed instead of by its English stem, and the words of a
term match as a phrase, as OGC API - Features - Part 9 requires. The triggers are
replaced and every stored vector is rebuilt. This migration is forward-only.
"""

from django.db import migrations

from core.search_triggers import search_vector_trigger_sql


# (table, field weights) for every searchable sta table, as first set in 0009 and 0011.
SEARCH_VECTORS = [
    (
        "sta_monitoringsite",
        {"name": "A", "description": "B", "code": "C", "type": "C", "tags::text": "D"},
    ),
    (
        "sta_datastream",
        {
            "name": "A", "description": "B", "sampled_medium": "C", "status": "C", "tags::text": "D",
        },
    ),
    (
        "sta_observedproperty",
        {"name": "A", "definition": "B", "description": "B", "type": "C", "code": "C"},
    ),
    (
        "sta_method",
        {
            "name": "A", "description": "B", "definition": "B", "type": "C",
            "sensor_model": "C", "sensor_model_manufacturer": "C",
            "sensor_model_definition": "C", "code": "C",
        },
    ),
    ("sta_unit", {"name": "A", "definition": "B", "symbol": "C", "type": "C"}),
    ("sta_processinglevel", {"name": "A", "description": "B", "definition": "B", "code": "C"}),
    ("sta_resultqualifier", {"description": "A", "name": "C"}),
    ("sta_sampledmedium", {"description": "A", "name": "C"}),
    ("sta_aggregationstatistic", {"description": "A", "name": "C"}),
    ("sta_datastreamstatus", {"description": "A", "name": "C"}),
    ("sta_methodtype", {"description": "A", "name": "C"}),
    ("sta_unittype", {"description": "A", "name": "C"}),
    ("sta_observedpropertytype", {"description": "A", "name": "C"}),
    ("sta_monitoringsitetype", {"description": "A", "name": "C"}),
    ("sta_linkedresourcetype", {"description": "A", "name": "C"}),
    ("sta_zreference", {"description": "A", "name": "C"}),
]


class Migration(migrations.Migration):

    dependencies = [
        ("sta", "0012_observation_unique_z"),
    ]

    operations = [
        search_vector_trigger_sql(table, field_weights) for table, field_weights in SEARCH_VECTORS
    ]
