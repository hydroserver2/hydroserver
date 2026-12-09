"""
SQL for the Postgres triggers that keep `SearchVectorField` columns current.

Migrations import this module, so a change here only affects migrations written after
it. To change how existing vectors are built, add a migration that calls
`search_vector_trigger_sql` again.
"""

from django.db import migrations


SEARCH_CONFIG = "simple"


def search_vector_expression(field_weights: dict[str, str], row: str = "") -> str:
    """
    Builds the tsvector expression for the given fields and weights, in order.

    `row` prefixes each field, e.g. "NEW." inside a trigger function. A field may carry
    a cast, such as "tags::text".
    """

    return " || ".join(
        f"setweight(to_tsvector('{SEARCH_CONFIG}', coalesce({row}{field}, '')), '{weight}')"
        for field, weight in field_weights.items()
    )


def search_vector_trigger_sql(
    table: str,
    field_weights: dict[str, str],
    vector_column: str = "search_vector",
) -> migrations.RunSQL:
    """
    Builds a migration operation that creates or replaces the triggers keeping a
    table's search vector current, then rebuilds the vector of every existing row.

    INSERT and UPDATE are handled by separate triggers rather than one combined
    `BEFORE INSERT OR UPDATE` trigger: the UPDATE trigger has a `WHEN` guard comparing
    OLD/NEW on only the source columns, so it skips recomputing the vector when a save
    touches unrelated columns (e.g. observation-statistics updates). INSERT has no OLD
    row to compare against, so it always runs unconditionally.

    The operation is forward-only, like the migrations that first added the triggers.
    """

    function_name = f"{table}_{vector_column}_trigger"
    insert_trigger_name = f"{table}_{vector_column}_ins_trg"
    update_trigger_name = f"{table}_{vector_column}_upd_trg"

    base_fields = dict.fromkeys(field.split("::", 1)[0] for field in field_weights)
    when_condition = " OR ".join(
        f"OLD.{field} IS DISTINCT FROM NEW.{field}" for field in base_fields
    )

    return migrations.RunSQL(sql=f"""
        CREATE OR REPLACE FUNCTION {function_name}() RETURNS trigger AS $$
        BEGIN
            NEW.{vector_column} := {search_vector_expression(field_weights, row="NEW.")};
            RETURN NEW;
        END
        $$ LANGUAGE plpgsql;

        DROP TRIGGER IF EXISTS {insert_trigger_name} ON {table};
        CREATE TRIGGER {insert_trigger_name}
        BEFORE INSERT ON {table}
        FOR EACH ROW EXECUTE FUNCTION {function_name}();

        DROP TRIGGER IF EXISTS {update_trigger_name} ON {table};
        CREATE TRIGGER {update_trigger_name}
        BEFORE UPDATE ON {table}
        FOR EACH ROW WHEN ({when_condition})
        EXECUTE FUNCTION {function_name}();

        UPDATE {table} SET {vector_column} = {search_vector_expression(field_weights)};
    """)
