from collections.abc import Mapping
from dataclasses import dataclass
from math import isfinite, sqrt


CRITERIA = ("urgency", "workdays_to_deadline", "max_estimated_days")
BENEFIT_CRITERIA = frozenset(("urgency", "max_estimated_days"))


@dataclass(frozen=True)
class TicketCriteria:
    urgency: float
    workdays_to_deadline: float
    max_estimated_days: float

    def values(self) -> dict[str, float]:
        return {
            "urgency": self.urgency,
            "workdays_to_deadline": self.workdays_to_deadline,
            "max_estimated_days": self.max_estimated_days,
        }


@dataclass(frozen=True)
class TicketRank:
    ticket_id: str
    score: float
    rank: int


def rank_tickets(
    tickets: Mapping[str, TicketCriteria],
    weights: Mapping[str, float],
) -> list[TicketRank]:
    """Rank the supplied ticket queue using vector-normalized TOPSIS."""
    if set(weights) != set(CRITERIA):
        raise ValueError(f"weights must define exactly: {', '.join(CRITERIA)}")

    numeric_weights = {name: float(weights[name]) for name in CRITERIA}
    if any(not isfinite(weight) or weight < 0 for weight in numeric_weights.values()):
        raise ValueError("weights must be finite, non-negative numbers")

    weight_total = sum(numeric_weights.values())
    if weight_total == 0:
        raise ValueError("at least one weight must be greater than zero")
    normalized_weights = {
        name: weight / weight_total for name, weight in numeric_weights.items()
    }

    if any(not ticket_id for ticket_id in tickets):
        raise ValueError("ticket IDs must not be empty")

    values = {ticket_id: ticket.values() for ticket_id, ticket in tickets.items()}
    for ticket_id, criteria in values.items():
        if any(not isfinite(value) or value < 0 for value in criteria.values()):
            raise ValueError(f"criteria for ticket {ticket_id!r} must be finite and non-negative")

    if not values:
        return []

    normalized: dict[str, dict[str, float]] = {
        ticket_id: {} for ticket_id in values
    }
    for criterion in CRITERIA:
        denominator = sqrt(sum(row[criterion] ** 2 for row in values.values()))
        for ticket_id, row in values.items():
            component = row[criterion] / denominator if denominator else 0.0
            normalized[ticket_id][criterion] = component * normalized_weights[criterion]

    ideal_best: dict[str, float] = {}
    ideal_worst: dict[str, float] = {}
    for criterion in CRITERIA:
        components = [row[criterion] for row in normalized.values()]
        if criterion in BENEFIT_CRITERIA:
            ideal_best[criterion] = max(components)
            ideal_worst[criterion] = min(components)
        else:
            ideal_best[criterion] = min(components)
            ideal_worst[criterion] = max(components)

    scores: list[tuple[str, float]] = []
    for ticket_id, row in normalized.items():
        distance_best = sqrt(
            sum((row[name] - ideal_best[name]) ** 2 for name in CRITERIA)
        )
        distance_worst = sqrt(
            sum((row[name] - ideal_worst[name]) ** 2 for name in CRITERIA)
        )
        distance_total = distance_best + distance_worst
        score = distance_worst / distance_total if distance_total else 0.5
        scores.append((ticket_id, score))

    scores.sort(key=lambda item: (-item[1], item[0]))
    return [
        TicketRank(ticket_id=ticket_id, score=score, rank=index)
        for index, (ticket_id, score) in enumerate(scores, start=1)
    ]