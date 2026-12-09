import uuid

from typing import Optional, Literal, get_args
from django.contrib.auth import get_user_model

from core.iam.models import ServiceAccount, Role
from core.iam.permissions.anonymous import AnonymousPrincipal
from interfaces.api.http.errors import NotFoundError, PermissionDeniedError
from interfaces.api.schemas import RoleSortByFields, RoleResponse
from interfaces.api.schemas.iam.role import ROLE_INCLUDE_RELATIONS
from interfaces.api.service import APIService

User = get_user_model()


class RoleAPIService(APIService):
    @staticmethod
    def get_role_for_action(
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        action: Literal["view", "edit", "delete"],
    ):
        queryset = Role.objects.filter(pk=uid).prefetch_related("permissions")
        queryset = principal.annotate_permissions(queryset)

        try:
            role = queryset.get()
        except Role.DoesNotExist:
            raise NotFoundError("Role does not exist")

        if not principal.can_view(role):
            raise NotFoundError("Role does not exist")

        if action != "view" and not getattr(principal, f"can_{action}")(role):
            raise PermissionDeniedError(
                f"You do not have permission to {action} this role"
            )

        return role

    def list(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        offset: Optional[int] = None,
        limit: Optional[int] = None,
        sortby: Optional[list[str]] = None,
        filtering: Optional[dict] = None,
        include: Optional[list[str]] = None,
    ):
        queryset = Role.objects

        for field in [
            "workspace_id",
        ]:
            if field in filtering:
                queryset = self.apply_filters(queryset, field, filtering[field])

        queryset, has_search = self.apply_search(queryset, filtering.get("q"))
        queryset = self.apply_sorting(
            queryset,
            sortby,
            list(get_args(RoleSortByFields)),
            rank=has_search,
        )

        queryset = (
            principal.filter_by_permission(queryset, "can_view")
            .select_related(
                *self.resolve_select_related_paths(self.resolve_include_set(include), ROLE_INCLUDE_RELATIONS)
            )
            .prefetch_related("permissions")
            .distinct()
        )

        queryset, meta = self.apply_pagination(queryset, offset, limit)
        roles = list(queryset)

        return {
            "data": [RoleResponse.model_validate(role) for role in roles],
            "meta": meta,
            "included": self.resolve_includes(roles, include, ROLE_INCLUDE_RELATIONS, principal),
        }

    def get(
        self,
        principal: User | ServiceAccount | AnonymousPrincipal,
        uid: uuid.UUID,
        include: Optional[list[str]] = None,
    ):
        role = self.get_role_for_action(principal=principal, uid=uid, action="view")

        return {
            "data": RoleResponse.model_validate(role),
            "included": self.resolve_includes([role], include, ROLE_INCLUDE_RELATIONS, principal),
        }
