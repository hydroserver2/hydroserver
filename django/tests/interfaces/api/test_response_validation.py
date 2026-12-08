from typing import Optional

import pytest
from pydantic import AliasChoices, Field

from interfaces.api.schemas.base import BaseGetResponse


class ExplicitAliasResponse(BaseGetResponse):
    phenomenon_time: str = Field(..., validation_alias=AliasChoices("phenomenonTime", "phenomenon_time"))
    no_data_value: Optional[float] = None


class Item:
    def __init__(self, **attributes):
        self.__dict__.update(attributes)


@pytest.fixture
def no_variable_fallback(monkeypatch):
    """Fails any lookup that falls back to Django's template Variable.resolve, which calls dir() on a miss."""

    def fail(*args, **kwargs):
        raise AssertionError("Variable.resolve was called")

    monkeypatch.setattr("ninja.schema.Variable.resolve", fail)


def test_validation_with_explicit_aliases_skips_variable_fallback(no_variable_fallback):
    response = ExplicitAliasResponse.model_validate(Item(phenomenon_time="2026-01-01", no_data_value=-9999))

    assert response.phenomenon_time == "2026-01-01"
    assert response.no_data_value == -9999


def test_validation_keeps_variable_fallback_for_indexable_objects():
    class Row:
        def __getitem__(self, key):
            if key == "phenomenonTime":
                return "2026-01-01"
            raise KeyError(key)

    assert ExplicitAliasResponse.model_validate(Row()).phenomenon_time == "2026-01-01"


def test_validating_a_schema_instance_returns_it_unchanged():
    response = ExplicitAliasResponse.model_validate(Item(phenomenon_time="2026-01-01"))

    assert ExplicitAliasResponse.model_validate(response) is response
