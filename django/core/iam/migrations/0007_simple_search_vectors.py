"""
Rebuild iam search vectors with the simple text search config, and add one to roles
(#652).

Search matches each word as typed instead of by its English stem, and the words of a
term match as a phrase, as OGC API - Features - Part 9 requires. This migration is
forward-only.
"""

import django.contrib.postgres.indexes
import django.contrib.postgres.search
from django.db import migrations

from core.search_triggers import search_vector_trigger_sql


class Migration(migrations.Migration):

    dependencies = [
        ("iam", "0006_v2_0_0"),
    ]

    operations = [
        search_vector_trigger_sql("iam_workspace", {"name": "A"}),
        migrations.AddField(
            model_name="role",
            name="search_vector",
            field=django.contrib.postgres.search.SearchVectorField(editable=False, null=True),
        ),
        search_vector_trigger_sql("iam_role", {"name": "A", "description": "B"}),
        migrations.AddIndex(
            model_name="role",
            index=django.contrib.postgres.indexes.GinIndex(
                fields=["search_vector"], name="iam_role_search_gin"
            ),
        ),
    ]
