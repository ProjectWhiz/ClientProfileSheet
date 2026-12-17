"""Deterministic client evaluation calculations shared conceptually with the web form."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any


CONFIG_PATH = Path(__file__).resolve().parents[1] / "src" / "data" / "evaluation_config.json"
NAICS_PATH = Path(__file__).resolve().parents[1] / "src" / "data" / "naics_2022.json"


def load_config() -> dict[str, Any]:
    with CONFIG_PATH.open(encoding="utf-8") as config_file:
        return json.load(config_file)


CONFIG = load_config()
with NAICS_PATH.open(encoding="utf-8") as naics_file:
    NAICS_INDUSTRIES: dict[str, str] = json.load(naics_file)["industries"]
NAICS_TITLES = {
    re.sub(r"[^a-z0-9]+", " ", title.casefold().replace("&", "and")).strip(): code
    for code, title in NAICS_INDUSTRIES.items()
}


def _text(profile: dict[str, Any], field: str) -> str:
    value = profile.get(field, "")
    return value.strip() if isinstance(value, str) else ""


def _has_text(profile: dict[str, Any], field: str) -> bool:
    return bool(_text(profile, field))


def _phone_present(profile: dict[str, Any]) -> bool:
    return any(
        len(re.sub(r"\D", "", _text(profile, field))) >= 7
        for field in ("officePhone", "mobile", "marketingPhone", "purchasingPhone")
    )


def _valid_email(profile: dict[str, Any]) -> bool:
    return re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", _text(profile, "email")) is not None


def _description_at_least(profile: dict[str, Any], field: str, length: int) -> bool:
    return len(_text(profile, field)) >= length


def _location_complete(profile: dict[str, Any]) -> bool:
    return all(_has_text(profile, field) for field in ("city", "state", "zip"))


def _match_naics_industry(industry: str) -> dict[str, str] | None:
    value = industry.strip()
    if value in NAICS_INDUSTRIES:
        code = value
    else:
        normalized = re.sub(r"[^a-z0-9]+", " ", value.casefold().replace("&", "and")).strip()
        code = NAICS_TITLES.get(normalized)
    if code is None:
        return None
    return {"code": code, "title": NAICS_INDUSTRIES[code]}


def _context_pair(profile: dict[str, Any], requested_addons: set[str]) -> bool:
    return _has_text(profile, "industry") and (
        _has_text(profile, "primaryNeed")
        or _description_at_least(profile, "basicNeedsGoals", 30)
        or bool(requested_addons)
    )


def _primary_need_and_goals(profile: dict[str, Any]) -> bool:
    return _has_text(profile, "primaryNeed") and _description_at_least(profile, "basicNeedsGoals", 30)


def score_customer_profile(
    profile: dict[str, Any], requested_addon_ids: list[str]
) -> dict[str, Any]:
    """Score only completeness and usefulness of submitted information, not business quality."""
    requested = set(requested_addon_ids)
    description = _text(profile, "businessDescription")
    goals_are_substantive = _description_at_least(profile, "basicNeedsGoals", 30)
    naics_industry = _match_naics_industry(_text(profile, "industry"))

    categories = {
        "businessSpecificity": (0.75 if len(description) >= 40 else 0)
        + (0.75 if len(description) >= 120 else 0),
        "businessIdentity": (
            (0.4 if _has_text(profile, "companyName") else 0)
            + (0.2 if _has_text(profile, "organizationType") else 0)
            + (0.2 if _has_text(profile, "website") else 0)
            + (0.2 if _location_complete(profile) else 0)
            + (0.5 if naics_industry else 0)
        ),
        "contactReadiness": (
            (0.5 if _has_text(profile, "contactName") else 0)
            + (0.5 if _valid_email(profile) else 0)
            + (0.5 if _phone_present(profile) else 0)
        ),
        "addonRequestClarity": (
            (0.75 if requested else 0) + (0.75 if goals_are_substantive else 0)
        ),
        "contextConsistency": (
            (0.75 if len(description) >= 40 else 0)
            + (0.75 if goals_are_substantive else 0)
            + (0.5 if _context_pair(profile, requested) else 0)
            + (0.5 if _primary_need_and_goals(profile) else 0)
        ),
        "profileCompleteness": 0.25
        * sum(
            (
                _has_text(profile, "companyName"),
                _has_text(profile, "industry"),
                _has_text(profile, "contactName"),
                _valid_email(profile),
                _phone_present(profile),
                len(description) >= 40,
                goals_are_substantive,
                _location_complete(profile),
            )
        ),
    }

    uncapped_total = round(sum(categories.values()), 2)
    total = min(CONFIG["customerScore"]["maximum"], uncapped_total)
    interpretation = next(
        row["label"]
        for row in CONFIG["customerScore"]["interpretations"]
        if row["minimum"] <= total <= row["maximum"]
    )
    return {
        "total": total,
        "uncappedTotal": uncapped_total,
        "interpretation": interpretation,
        "categories": categories,
        "naicsIndustry": naics_industry,
    }


def calculate_evaluation(
    assessment_answers: list[int],
    profile: dict[str, Any],
    requested_addon_ids: list[str],
    verified_answers: list[int | None] | None = None,
    recommended_addon_ids: list[str] | None = None,
) -> dict[str, Any]:
    """Calculate readiness, information-quality, and add-on values independently."""
    questions = CONFIG["assessmentQuestions"]
    if len(assessment_answers) != len(questions) or any(
        type(answer) is not int or answer not in (0, 1, 2) for answer in assessment_answers
    ):
        raise ValueError(f"Provide exactly {len(questions)} assessment scores, each 0, 1, or 2.")

    verified = verified_answers or [None] * len(questions)
    if len(verified) != len(questions) or any(
        answer is not None and (type(answer) is not int or answer not in (0, 1, 2))
        for answer in verified
    ):
        raise ValueError(f"Verified scores must contain {len(questions)} values of 0, 1, 2, or null.")

    services_by_id = {
        service["id"]: service
        for service in CONFIG["serviceCatalog"]
        if service["isActive"]
    }
    requested = _resolve_addons(requested_addon_ids, services_by_id)
    recommended = _resolve_addons(recommended_addon_ids or [], services_by_id)
    requested_ids = {service["id"] for service in requested}
    if requested_ids.intersection(service["id"] for service in recommended):
        raise ValueError("An add-on cannot be both requested and recommended.")

    self_score = sum(assessment_answers)
    tier_name = next(
        name
        for name, tier in CONFIG["tiers"].items()
        if tier["minimumScore"] <= self_score <= tier["maximumScore"]
    )
    tier = CONFIG["tiers"][tier_name]
    verified_score = sum(verified) if all(answer is not None for answer in verified) else None
    requested_value = sum(service["price"] for service in requested)
    recommended_value = sum(service["price"] for service in recommended)

    return {
        "selfReportedScore": self_score,
        "preliminaryTier": tier_name,
        "tierProgram": tier["program"],
        "tierProgramPrice": tier["price"],
        "tierDurationDays": tier["durationDays"],
        "verifiedScore": verified_score,
        "scoreDifference": self_score - verified_score if verified_score is not None else None,
        "customerScore": score_customer_profile(profile, requested_addon_ids),
        "requestedBusinessAddons": [service for service in requested if service["category"] == "Business"],
        "requestedMarketingAddons": [service for service in requested if service["category"] == "Marketing"],
        "requestedServiceValue": requested_value,
        "recommendedAddons": recommended,
        "maximumSuggestedUpsellValue": recommended_value,
        "estimatedUpsellValue": None,
        "totalEstimatedOpportunity": None,
        "combinedOpportunity": None,
    }


def _resolve_addons(ids: list[str], services: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    if len(ids) != len(set(ids)):
        raise ValueError("Add-on IDs must not contain duplicates.")
    unknown = set(ids) - services.keys()
    if unknown:
        raise ValueError(f"Unknown or inactive add-on IDs: {', '.join(sorted(unknown))}.")
    return [services[addon_id] for addon_id in ids]


if __name__ == "__main__":
    submission = json.load(sys.stdin)
    print(
        json.dumps(
            calculate_evaluation(
                submission["assessmentAnswers"],
                submission["profile"],
                submission.get("requestedAddonIds", []),
                submission.get("verifiedAnswers"),
                submission.get("recommendedAddonIds", []),
            ),
            indent=2,
        )
    )
