"""
Rebuild products search vectors with the simple text search config (#652).

Search matches each word as typed instead of by its English stem, and the words of a
term match as a phrase, as OGC API - Features - Part 9 requires. This migration is
forward-only.
"""

from django.db import migrations

from core.search_triggers import search_vector_trigger_sql


class Migration(migrations.Migration):

    dependencies = [
        ("products", "0005_v2_0_0"),
    ]

    operations = [
        search_vector_trigger_sql("products_ratingcurve", {"name": "A", "description": "B", "fitting_method": "C"}),
    ]
